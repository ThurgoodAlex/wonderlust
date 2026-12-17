"""``pick-extract <city>``: print the smallest Geofabrik extract that contains a city (ADR-019).

Curated cities use BBBike's city extracts, which cover about 200 cities. Any other city's walking
network and map come from Geofabrik, which splits the whole planet into regions. Their index
(``index-v1.json``) carries each region's outline; the smallest one around the city's box is the
quickest to download and clip.
"""

import argparse
import json
import sys
import urllib.request
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any

from .cities import RAW_DIR, get_city
from .overpass import USER_AGENT

INDEX_URL = "https://download.geofabrik.de/index-v1.json"

Ring = Sequence[Sequence[float]]  # [[lng, lat], ...]


def _inside(lng: float, lat: float, ring: Ring) -> bool:
    """Ray casting: whether a point is inside a ring."""
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lng < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def _polygons(geometry: Mapping[str, Any]) -> list[list[Ring]]:
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    if geometry["type"] == "MultiPolygon":
        return list(geometry["coordinates"])
    return []


def _contains(polygons: list[list[Ring]], lng: float, lat: float) -> bool:
    return any(
        _inside(lng, lat, rings[0]) and not any(_inside(lng, lat, hole) for hole in rings[1:])
        for rings in polygons
        if rings
    )


def _area(polygons: list[list[Ring]]) -> float:
    """Shoelace area of the outer rings, in square degrees: only compared, never shown."""
    total = 0.0
    for rings in polygons:
        ring = rings[0]
        total += abs(
            sum(
                ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
                for i in range(len(ring) - 1)
            )
            / 2
        )
    return total


def pick_region(
    features: Iterable[Mapping[str, Any]], bbox: tuple[float, float, float, float]
) -> Mapping[str, Any] | None:
    """The smallest region whose outline contains all four corners of a (W, S, E, N) box."""
    west, south, east, north = bbox
    corners = [(west, south), (west, north), (east, south), (east, north)]
    best: tuple[float, Mapping[str, Any]] | None = None
    for feature in features:
        if not feature.get("properties", {}).get("urls", {}).get("pbf"):
            continue
        polygons = _polygons(feature.get("geometry") or {"type": "None"})
        if not polygons or not all(_contains(polygons, lng, lat) for lng, lat in corners):
            continue
        area = _area(polygons)
        if best is None or area < best[0]:
            best = (area, feature)
    return best[1] if best else None


def load_index(cache: Path) -> list[Mapping[str, Any]]:
    if not cache.exists():
        request = urllib.request.Request(INDEX_URL, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=300) as response:
            data = response.read()
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_bytes(data)
    return json.loads(cache.read_text(encoding="utf-8"))["features"]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pick-extract", description=__doc__)
    parser.add_argument("city", help="city slug, e.g. prague or r62428")
    parser.add_argument("--index", type=Path, default=RAW_DIR / "geofabrik-index.json")
    args = parser.parse_args(argv)
    city = get_city(args.city)
    region = pick_region(load_index(args.index), city.bbox)
    if region is None:
        print(f"No Geofabrik region contains {city.name}'s box {city.bbox}", file=sys.stderr)
        return 1
    properties = region["properties"]
    print(f"{city.name}: {properties['name']} ({properties['id']})", file=sys.stderr)
    print(properties["urls"]["pbf"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
