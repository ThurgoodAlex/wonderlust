"""``build-pack <city>``: fetch places, route walking distances and write a city pack.

Places come from the Overpass API. The walking network comes from an OSM extract in osmium's
OPL format (see ``.github/workflows/build-pack.yml`` for how it is made), because Overpass
can't reliably serve a whole city's footpaths.

``--quick`` makes an on-demand city's first pack in about a minute (ADR-019): no walking
network (the app estimates walks from straight-line distance), with kinds and must-sees from
the same Overpass answer, checked by the quality gate. The full build later reuses the cached
places, so both packs list the same places in the same order.
"""

import argparse
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import pack_id
from .cities import get_city
from .describe import add_kinds, get_json
from .must_see import fetch_fame, load_overrides, mark_must_sees, rank_must_sees, save_fame
from .neighborhoods import extract_neighborhoods
from .opl import read_opl
from .overpass import fetch, places_query
from .pack import (
    MAX_COMPRESSED_BYTES,
    MIN_HOURS_PARSE_RATE,
    build_pack,
    compressed_size,
    hours_parse_rate,
    serialize,
)
from .places import extract_places
from .quality import check_pack
from .stations import add_stations, fetch_stations
from .walking import DEFAULT_NEIGHBORS, WalkGraph, walking_neighbors

BUILD_DIR = Path(__file__).resolve().parents[2] / "build"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="build-pack", description=__doc__)
    parser.add_argument("city", help="city slug, e.g. prague")
    parser.add_argument("--refresh", action="store_true", help="re-download places")
    parser.add_argument(
        "--walking-opl",
        type=Path,
        help="walking network as OPL (default: build/raw/<city>/walking.opl)",
    )
    parser.add_argument(
        "--print-bbox",
        action="store_true",
        help="print the city's west,south,east,north box for osmium extract and exit",
    )
    parser.add_argument("--out", type=Path, help="also copy the pack here")
    parser.add_argument("--neighbors", type=int, default=DEFAULT_NEIGHBORS)
    parser.add_argument(
        "--quick", action="store_true", help="no walking network; add kinds and must-sees"
    )
    args = parser.parse_args(argv)

    city = get_city(args.city)
    if args.print_bbox:
        print(",".join(str(value) for value in city.bbox))
        return 0
    raw_dir = BUILD_DIR / "raw" / city.slug
    walking_opl = args.walking_opl or raw_dir / "walking.opl"
    if not args.quick and not walking_opl.exists():
        log(f"Walking network not found at {walking_opl}; see the Build city pack workflow.")
        return 1

    log(f"Fetching places for {city.name}…")
    # Stations are a separate, small Overpass query: ask for them while the places load.
    background = ThreadPoolExecutor(max_workers=1)
    stations_job = background.submit(fetch_stations, city, raw_dir, refresh=args.refresh)
    places_data = fetch(places_query(city), raw_dir / "places.json", refresh=args.refresh)
    places = extract_places(places_data["elements"])
    neighborhoods = extract_neighborhoods(places_data["elements"])
    log(f"{len(places)} places, {len(neighborhoods)} neighborhoods")
    if not places:
        log("No places found; check the city boundary relation.")
        return 1

    if args.quick:
        walking: list[list[tuple[int, int]]] = [[] for _ in places]
        args.neighbors = 0
    else:
        log(f"Reading the walking network from {walking_opl}…")
        with walking_opl.open(encoding="utf-8") as lines:
            graph = WalkGraph.from_elements(read_opl(lines))
        log(f"Walking graph: {len(graph)} vertices. Routing {args.neighbors} neighbors per place…")
        walking = walking_neighbors([(p.lat, p.lng) for p in places], graph, k=args.neighbors)

    pack = build_pack(
        city,
        places,
        neighborhoods,
        walking,
        osm_timestamp=places_data["osm3s"]["timestamp_osm_base"],
        neighbors_per_place=args.neighbors,
    )
    stations, missing_stations = stations_job.result()
    background.shutdown()
    if missing_stations:
        log(f"Warning: stations not found: {', '.join(missing_stations)}")
    add_stations(pack, city, stations)
    if args.quick:
        tags_by_id = {f"{e['type']}/{e['id']}": e.get("tags", {}) for e in places_data["elements"]}
        add_kinds(pack, tags_by_id)
        fame = fetch_fame(pack["places"], tags_by_id, get_json)
        save_fame(fame, raw_dir / "fame.json")
        mark_must_sees(pack, rank_must_sees(pack["places"], fame, load_overrides(city.slug)))
    data = serialize(pack)
    size = compressed_size(data)
    report(pack, len(data), size)
    if size > MAX_COMPRESSED_BYTES:
        log(f"Pack is {size:,} bytes gzipped, over the {MAX_COMPRESSED_BYTES:,} byte target.")
        return 1
    if (rate := hours_parse_rate(pack)) < MIN_HOURS_PARSE_RATE:
        # A new city's opening-hours style needs parser support before its plans can be trusted.
        log(f"Only {rate:.0%} of tagged opening hours parse, under {MIN_HOURS_PARSE_RATE:.0%}.")
        return 1
    if args.quick and (problems := check_pack(pack, routed=False)):
        for problem in problems:
            log(f"Quality check failed: {problem}")
        return 1

    file_name = f"{pack_id(city.slug).replace('@', '.')}.json"
    targets = [BUILD_DIR / file_name] + ([args.out / file_name] if args.out else [])
    for target in targets:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        log(f"Wrote {target}")
    return 0


def report(pack: dict, raw_bytes: int, gzip_bytes: int) -> None:
    places = pack["places"]
    categories = Counter(p["category"] for p in places)
    with_hours = sum(1 for p in places if p["openingHours"])
    parsed = sum(1 for p in places if p["hours"] is not None)
    routed = sum(1 for p in places if p["walk"])
    log("Categories: " + ", ".join(f"{c} {n}" for c, n in categories.most_common()))
    log(f"Opening hours: {with_hours} tagged, {parsed} parsed ({hours_parse_rate(pack):.0%})")
    log(f"Walking routes: {routed}/{len(places)} places routed")
    log(f"Size: {raw_bytes:,} bytes raw, {gzip_bytes:,} bytes gzipped")


def log(message: str) -> None:
    print(message, file=sys.stderr)


if __name__ == "__main__":
    sys.exit(main())
