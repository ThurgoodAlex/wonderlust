"""Assemble a city pack from places, neighborhoods and walking distances."""

import gzip
import json
from typing import Any

from . import pack_id
from .cities import City
from .neighborhoods import Neighborhood, NeighborhoodLocator
from .places import Place
from .walking import DETOUR_FACTOR, METERS_PER_MINUTE

ATTRIBUTION = "© OpenStreetMap contributors, available under the ODbL 1.0"
MAX_COMPRESSED_BYTES = 3 * 1024 * 1024  # PRD §4.1 target: under ~2-3 MB compressed
# A place whose hours don't parse is planned on assumed hours, which can book it while it's shut.
MIN_HOURS_PARSE_RATE = 0.9
COORDINATE_DECIMALS = 5  # about 1 m


def build_pack(
    city: City,
    places: list[Place],
    neighborhoods: list[Neighborhood],
    walking: list[list[tuple[int, int]]],
    *,
    osm_timestamp: str,
    neighbors_per_place: int,
) -> dict[str, Any]:
    if len(walking) != len(places):
        raise ValueError("walking must have one entry per place")
    locator = NeighborhoodLocator(neighborhoods)
    lats = [p.lat for p in places]
    lngs = [p.lng for p in places]
    return {
        "id": pack_id(city.slug),
        "city": city.name,
        "osmTimestamp": osm_timestamp,
        "attribution": ATTRIBUTION,
        "bbox": [min(lats), min(lngs), max(lats), max(lngs)] if places else None,
        "walking": {
            "metersPerMinute": METERS_PER_MINUTE,
            "detourFactor": DETOUR_FACTOR,
            "neighborsPerPlace": neighbors_per_place,
        },
        "neighborhoods": [
            {"name": n.name, "lat": _coord(n.lat), "lng": _coord(n.lng)} for n in neighborhoods
        ],
        "places": [
            _place_entry(place, locator.locate(place.lat, place.lng), legs)
            for place, legs in zip(places, walking, strict=True)
        ],
    }


def _place_entry(place: Place, neighborhood: int, legs: list[tuple[int, int]]) -> dict[str, Any]:
    hours = place.hours
    entry: dict[str, Any] = {
        "osmId": place.osm_id,
        "name": place.name,
        "lat": _coord(place.lat),
        "lng": _coord(place.lng),
        "category": place.category,
        "neighborhood": neighborhood,
        "chain": place.chain,
        "openingHours": place.opening_hours,
        # null: unknown or unparseable; []: always closed.
        "hours": None if hours is None else [list(interval) for interval in hours],
        "signals": place.signals(),
        # Flat [placeIndex, meters, placeIndex, meters, ...] keeps the pack small.
        "walk": [value for leg in legs for value in leg],
    }
    if (fee := place.fee) is not None:
        entry["fee"] = fee
    if cuisine := place.tags.get("cuisine"):
        entry["cuisine"] = [c.strip() for c in cuisine.split(";") if c.strip()]
    return entry


def _coord(value: float) -> float:
    return round(value, COORDINATE_DECIMALS)


def serialize(pack: dict[str, Any]) -> bytes:
    """Compact, deterministic JSON."""
    return json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode()


def hours_parse_rate(pack: dict[str, Any]) -> float:
    """Share of places with an ``opening_hours`` tag whose hours parsed."""
    tagged = [p for p in pack["places"] if p["openingHours"]]
    if not tagged:
        return 1.0
    return sum(1 for p in tagged if p["hours"] is not None) / len(tagged)


def compressed_size(data: bytes) -> int:
    return len(gzip.compress(data, compresslevel=9, mtime=0))
