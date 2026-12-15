"""``build-pack <city>``: fetch OSM data and write a city pack."""

import argparse
import sys
from collections import Counter
from pathlib import Path

from . import pack_id
from .cities import get_city
from .neighborhoods import extract_neighborhoods
from .overpass import fetch, places_query, walking_query
from .pack import MAX_COMPRESSED_BYTES, build_pack, compressed_size, serialize
from .places import extract_places
from .walking import DEFAULT_NEIGHBORS, WalkGraph, walking_neighbors

BUILD_DIR = Path(__file__).resolve().parents[2] / "build"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="build-pack", description=__doc__)
    parser.add_argument("city", help="city slug, e.g. prague")
    parser.add_argument("--refresh", action="store_true", help="re-download OSM data")
    parser.add_argument("--out", type=Path, help="also copy the pack here")
    parser.add_argument("--neighbors", type=int, default=DEFAULT_NEIGHBORS)
    args = parser.parse_args(argv)

    city = get_city(args.city)
    raw_dir = BUILD_DIR / "raw" / city.slug

    log(f"Fetching places for {city.name}…")
    places_data = fetch(places_query(city), raw_dir / "places.json", refresh=args.refresh)
    log("Fetching the walking network (this is the big download)…")
    walking_data = fetch(walking_query(city), raw_dir / "walking.json", refresh=args.refresh)

    places = extract_places(places_data["elements"])
    neighborhoods = extract_neighborhoods(places_data["elements"])
    log(f"{len(places)} places, {len(neighborhoods)} neighborhoods")

    graph = WalkGraph.from_elements(walking_data["elements"])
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
    data = serialize(pack)
    size = compressed_size(data)
    report(pack, len(data), size)
    if size > MAX_COMPRESSED_BYTES:
        log(f"Pack is {size:,} bytes gzipped, over the {MAX_COMPRESSED_BYTES:,} byte target.")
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
    log(f"Opening hours: {with_hours} tagged, {parsed} parsed")
    log(f"Walking routes: {routed}/{len(places)} places routed")
    log(f"Size: {raw_bytes:,} bytes raw, {gzip_bytes:,} bytes gzipped")


def log(message: str) -> None:
    print(message, file=sys.stderr)


if __name__ == "__main__":
    sys.exit(main())
