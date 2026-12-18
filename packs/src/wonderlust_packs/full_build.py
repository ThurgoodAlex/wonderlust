"""``full-build <city>``: upgrade an on-demand city's quick pack to a full one (ADR-019).

Runs in AWS CodeBuild after the quick build (``lambda_build.py``). It reads the quick build's raw
Overpass answers back from S3, so the full pack lists exactly the same places in the same order,
then adds what a quick pack skips: real footpath routes to each place's nearest neighbors,
descriptions, and the city's offline map (PMTiles). The steps are the ones the Build city pack
workflow runs for the curated cities, with the same quality gate. On success the city's
``city.json`` points at the full pack; on failure the quick pack stays and the city is marked
as not upgraded.
"""

import contextlib
import io
import json
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from . import cli, describe, geofabrik, must_see, walkgraph
from .cities import BUILD_DIR, RAW_DIR, City, get_city
from .lambda_build import PACK_CACHE, AwsPorts, Ports, iso
from .overpass import fetch, places_query
from .pack import ATTRIBUTION
from .quality import check_pack
from .stations import fetch_stations

CITY_CACHE = "no-cache"
# Only the layers the app's map style draws, as in the Build city pack workflow.
TILE_LAYERS = (
    "water,waterway,landcover,landuse,park,building,transportation,transportation_name,"
    "aeroway,aerodrome_label,boundary,water_name,place"
)
# A download that stays under this speed for a minute is abandoned instead of waited on: a
# regional extract once stalled a GitHub runner for 25 minutes.
MIN_BYTES_PER_SECOND = 1_000_000
STALL_SECONDS = 60
# Where the image keeps the Planetiler jar and the map data it needs (see Dockerfile.full).
TILER_JAR = Path("/opt/planetiler.jar")
TILER_DATA = Path("/data")

Run = Callable[[Sequence[str]], None]


class FullBuildError(Exception):
    """A step failed; the message says which, for the build log."""


class FullPorts(Ports, Protocol):
    """What a full build needs from AWS beyond a quick one."""

    def download_raw(self, slug: str, target: Path) -> int:
        """Copy the quick build's raw files into ``target``; returns how many."""
        ...

    def upload_file(self, key: str, path: Path, content_type: str, cache_control: str) -> None: ...

    def read_object(self, key: str) -> bytes | None: ...

    def fetch_region(self, key: str, target: Path) -> bool:
        """Copy a saved regional extract to ``target``; False when there is none."""
        ...

    def store_region(self, key: str, path: Path) -> None:
        """Keep a regional extract so the next city in that region doesn't download it."""
        ...


def run_command(command: Sequence[str], cwd: Path | None = None) -> None:
    started = time.monotonic()
    print(f"$ {' '.join(command)}", file=sys.stderr, flush=True)
    result = subprocess.run(command, cwd=cwd, check=False)
    print(f"  ({time.monotonic() - started:.0f}s)", file=sys.stderr, flush=True)
    if result.returncode != 0:
        raise FullBuildError(f"{command[0]} failed with exit code {result.returncode}")


def step(name: str) -> None:
    print(f"== {name} {datetime.now(UTC):%H:%M:%S}", file=sys.stderr, flush=True)


def download_command(url: str, target: Path) -> list[str]:
    return [
        "curl",
        "-fsSL",
        "--retry",
        "3",
        "--speed-limit",
        str(MIN_BYTES_PER_SECOND),
        "--speed-time",
        str(STALL_SECONDS),
        "-o",
        str(target),
        url,
    ]


def cli_step(main: Callable[[list[str]], int], argv: list[str], name: str) -> None:
    step(name)
    if main(argv) != 0:
        raise FullBuildError(f"{name} failed")


def full_build(
    slug: str,
    ports: FullPorts,
    work: Path,
    run: Run = run_command,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> bool:
    """Build and publish the full pack. Returns whether the city now has one."""
    ports.set_state(slug, upgrade="building", updatedAt=iso(now()))
    try:
        build = _build(slug, ports, work, run, now)
    except Exception as error:
        print(f"{slug}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        ports.set_state(slug, upgrade="failed", updatedAt=iso(now()))
        return False
    ports.set_state(slug, stage="full", upgrade="done", build=build, updatedAt=iso(now()))
    return True


def _build(slug: str, ports: FullPorts, work: Path, run: Run, now: Callable[[], datetime]) -> str:
    step("Read the quick build's places")
    # Cities quick-built before the raw files were kept have none: their places are fetched again
    # (the list can differ a little from the quick pack's).
    refresh = ports.download_raw(slug, RAW_DIR / slug) == 0
    quick = ports.read_object(f"cities/{slug}/city.json")
    if quick is None:
        raise FullBuildError("the city has no quick pack to upgrade")
    city = get_city(slug)
    if refresh:
        # Fetched before the long download, so a busy Overpass fails the build in minutes, not
        # after the extract has been downloaded and routed on a paid instance.
        step("No saved places: fetching them again")
        _fetch_raw(city)

    step("Pick and download the extract")
    region = geofabrik.pick_region(
        geofabrik.load_index(RAW_DIR / "geofabrik-index.json"), city.bbox
    )
    if region is None:
        raise FullBuildError(f"no Geofabrik region contains {city.name}")
    print(f"Region: {region['properties']['name']}", file=sys.stderr, flush=True)
    country = work / "country.osm.pbf"
    region_key = f"regions/{region['properties']['id']}.osm.pbf"
    if ports.fetch_region(region_key, country):
        print("Extract: from the saved copy", file=sys.stderr, flush=True)
    else:
        run(download_command(region["properties"]["urls"]["pbf"], country))
        ports.store_region(region_key, country)
    print(f"Extract: {country.stat().st_size:,} bytes", file=sys.stderr, flush=True)

    step("Clip the extract to the city")
    bbox = ",".join(str(value) for value in city.bbox)
    clipped = work / "city.osm.pbf"
    walking = work / "walking.osm.pbf"
    opl = RAW_DIR / slug / "walking.opl"
    run(["osmium", "extract", "--bbox", bbox, "--strategy", "complete_ways", str(country),
         "-o", str(clipped), "--overwrite"])  # fmt: skip
    run(["osmium", "tags-filter", str(clipped), "w/highway", "-o", str(walking), "--overwrite"])
    run(["osmium", "cat", str(walking), "-f", "opl,add_metadata=false", "-o", str(opl),
         "--overwrite"])  # fmt: skip

    cli_argv = [slug, "--walking-opl", str(opl)]
    # The map's tiles need only the extract, and routing is one slow thread of Python: do both
    # at once.
    tiles_job = _in_background(lambda: _build_tiles(slug, bbox, country, work, run))
    cli_step(cli.main, cli_argv, "Route footpaths and build the pack")
    pack_path = BUILD_DIR / f"{slug}.v1.json"
    _add_descriptions_and_must_sees(slug, pack_path, clipped, work, run)

    walk_path = _build_walk_graph(slug, opl)

    step("Check the pack")
    problems = check_pack(json.loads(pack_path.read_text(encoding="utf-8")), routed=True)
    if problems:
        raise FullBuildError("quality check failed: " + "; ".join(problems))

    tiles = tiles_job()

    step("Publish")
    build = now().strftime("%Y%m%d%H%M%S")
    pack_key = f"cities/{slug}/{build}.v1.json"
    tiles_key = f"cities/{slug}/{build}.v1.pmtiles"
    ports.upload_file(pack_key, pack_path, "application/json", PACK_CACHE)
    ports.upload_file(tiles_key, tiles, "application/octet-stream", PACK_CACHE)
    walk_key = None
    if walk_path:
        # Named like the pack with `.walk` before `.json`, as the curated cities' files are.
        walk_key = f"cities/{slug}/{build}.v1.walk.json"
        ports.upload_file(walk_key, walk_path, "application/json", PACK_CACHE)
    info = {
        **json.loads(quick),
        "stage": "full",
        "build": build,
        "pack": pack_key,
        "tiles": tiles_key,
        **({"walk": walk_key} if walk_key else {}),
        "builtAt": iso(now()),
        "attribution": ATTRIBUTION,
    }
    ports.put_object(
        f"cities/{slug}/city.json", json.dumps(info).encode(), "application/json", CITY_CACHE
    )
    return build


def _fetch_raw(city: City) -> None:
    """The places and stations Overpass has, saved where the pack builder reads them."""
    raw_dir = RAW_DIR / city.slug
    fetch(places_query(city), raw_dir / "places.json", refresh=True)
    fetch_stations(city, raw_dir, refresh=True)


def _in_background(job: Callable[[], Path]) -> Callable[[], Path]:
    """Start ``job`` now; the returned function waits for it and gives its result or error."""
    outcome: dict[str, Path | BaseException] = {}

    def work_it() -> None:
        try:
            outcome["result"] = job()
        except BaseException as error:
            outcome["error"] = error

    # A daemon thread, so a build that fails while it runs isn't held up waiting for it.
    thread = threading.Thread(target=work_it, daemon=True)
    thread.start()

    def wait() -> Path:
        thread.join()
        if "error" in outcome:
            raise outcome["error"]  # type: ignore[misc]
        result = outcome["result"]
        assert isinstance(result, Path)
        return result

    return wait


def _build_walk_graph(slug: str, opl: Path) -> Path | None:
    """The footpath graph the map draws routes over (ADR-021). Optional: without it the map
    draws straight lines, so a failure here doesn't stop the upgrade."""
    step("Build the footpath graph")
    path = BUILD_DIR / f"{slug}.v1.walk.json"
    try:
        path.unlink(missing_ok=True)
        walkgraph.main([slug, "--walking-opl", str(opl)])
    except Exception as error:
        print(f"Footpath graph failed: {type(error).__name__}: {error}", file=sys.stderr)
    return path if path.exists() else None


def _add_descriptions_and_must_sees(
    slug: str, pack_path: Path, clipped: Path, work: Path, run: Run
) -> None:
    ids = work / "place-ids.txt"
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        describe.main([slug, str(pack_path), "--print-ids"])
    ids.write_text(out.getvalue(), encoding="utf-8")
    tags = work / "place-tags.opl"
    try:
        run(["osmium", "getid", str(clipped), "-i", str(ids), "-f", "opl,add_metadata=false",
             "-o", str(tags), "--overwrite"])  # fmt: skip
    except FullBuildError:
        # getid exits 1 when some places have left OSM since the quick build read them.
        print("Some places are not in the extract", file=sys.stderr, flush=True)
    if not tags.exists():
        raise FullBuildError("none of the places were found in the extract")
    cli_step(describe.main, [slug, str(pack_path), "--tags", str(tags)], "Add descriptions")
    cli_step(must_see.main, [slug, str(pack_path), "--tags", str(tags)], "Rank must-sees")


def _build_tiles(slug: str, bbox: str, country: Path, work: Path, run: Run) -> Path:
    step("Build the offline map")
    tiles_input = work / "tiles.osm.pbf"
    # "smart" keeps whole multipolygons (rivers, parks) that cross the city's edge.
    run(["osmium", "extract", "--bbox", bbox, "--strategy", "smart", str(country),
         "-o", str(tiles_input), "--overwrite"])  # fmt: skip
    output = work / f"{slug}.v1.pmtiles"
    run(["java", "-Xmx6g", "-jar", str(TILER_JAR), f"--osm-path={tiles_input}",
         f"--bounds={bbox}", "--download", f"--download_dir={TILER_DATA / 'sources'}",
         f"--tmpdir={work / 'tmp'}", f"--only-layers={TILE_LAYERS}", "--languages=en",
         "--exclude-ids", "--maxzoom=14", "--force", f"--output={output}"])  # fmt: skip
    return output


class AwsFullPorts(AwsPorts):
    """S3 and DynamoDB, plus the raw files and file uploads a full build needs."""

    def download_raw(self, slug: str, target: Path) -> int:
        import boto3

        s3 = self._s3 = self._s3 or boto3.client("s3")
        prefix = f"raw/{slug}/"
        count = 0
        target.mkdir(parents=True, exist_ok=True)
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                name = item["Key"].removeprefix(prefix)
                s3.download_file(self.bucket, item["Key"], str(target / name))
                count += 1
        return count

    def upload_file(self, key: str, path: Path, content_type: str, cache_control: str) -> None:
        import boto3

        s3 = self._s3 = self._s3 or boto3.client("s3")
        s3.upload_file(
            str(path),
            self.bucket,
            key,
            ExtraArgs={"ContentType": content_type, "CacheControl": cache_control},
        )

    def read_object(self, key: str) -> bytes | None:
        import boto3

        s3 = self._s3 = self._s3 or boto3.client("s3")
        try:
            return s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        except s3.exceptions.NoSuchKey:
            return None

    def fetch_region(self, key: str, target: Path) -> bool:
        import boto3
        from botocore.exceptions import ClientError

        s3 = self._s3 = self._s3 or boto3.client("s3")
        try:
            s3.download_file(self.bucket, key, str(target))
        except ClientError as error:
            if error.response.get("Error", {}).get("Code") in {"404", "NoSuchKey"}:
                return False
            raise
        return True

    def store_region(self, key: str, path: Path) -> None:
        import boto3

        s3 = self._s3 = self._s3 or boto3.client("s3")
        try:
            s3.upload_file(str(path), self.bucket, key)
        except Exception as error:
            print(f"Couldn't save the extract: {error}", file=sys.stderr, flush=True)


def main(argv: list[str] | None = None) -> int:
    import argparse
    import os
    import tempfile

    parser = argparse.ArgumentParser(prog="full-build", description=__doc__)
    parser.add_argument("city", help="on-demand city id, e.g. r62428")
    args = parser.parse_args(argv)
    # CodeBuild's disk is plenty; the work folder is thrown away with the build.
    with tempfile.TemporaryDirectory(dir=os.environ.get("WORK_DIR")) as folder:
        work = Path(folder)
        (work / "tmp").mkdir()
        ok = full_build(args.city, AwsFullPorts(), work)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
