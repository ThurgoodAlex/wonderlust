"""Describe an on-demand city (ADR-019) from its OSM boundary relation.

Curated cities have a hand-written entry in ``cities.py``. Any other city is named by its
boundary relation (``r62428``) and described from OSM and Wikidata: its name, country, box and
how much of it a pack covers. The description is cached next to the city's other raw data, so
later steps of a build (and a rebuild) see the same city without asking again.
"""

import json
import math
from collections.abc import Mapping
from dataclasses import asdict
from pathlib import Path
from typing import Any

from .cities import RAW_DIR, City, relation_id
from .describe import GetJson, get_json
from .geo import EARTH_RADIUS_METERS
from .must_see import claim_values, entities
from .overpass import fetch

# Prague (496 km²) and Vienna (415 km²) are covered whole. A boundary much bigger than that is
# a metro area (Tokyo, Los Angeles, Greater London), most of it suburbs a visitor never sees,
# and too many places for one pack; such a pack covers a circle around the centre instead,
# about the area of Munich.
MAX_WHOLE_AREA_KM2 = 600.0
CIRCLE_METERS = 9_000

AREA = "P2046"
# Wikidata units for P2046, in km² each.
_KM2_PER_UNIT = {
    "Q712226": 1.0,  # square kilometre
    "Q35852": 0.01,  # hectare
    "Q25343": 1e-6,  # square metre
    "Q232291": 2.589988,  # square mile
    "Q81292": 0.00404686,  # acre
}


def relation_query(relation: int) -> str:
    """The relation's tags and bounds, and its centre node (``admin_centre``, else ``label``)."""
    return f"""[out:json][timeout:60];
rel({relation});
out tags bb;
node(r:"admin_centre");
out;
rel({relation});
node(r:"label");
out;
"""


def country_query(lat: float, lng: float) -> str:
    return f"""[out:json][timeout:60];
is_in({lat},{lng});
area._["admin_level"="2"];
out tags;
"""


def area_km2(entity: Mapping[str, Any]) -> float | None:
    """The item's area from Wikidata, in km², or None if it has none in a known unit."""
    for value in claim_values(entity, AREA):
        unit = str(value.get("unit", "")).rsplit("/", 1)[-1]
        if unit in _KM2_PER_UNIT:
            return abs(float(value["amount"])) * _KM2_PER_UNIT[unit]
    return None


def box_area_km2(bbox: tuple[float, float, float, float]) -> float:
    """The area of the ellipse inside a (west, south, east, north) box: a boundary's rough size."""
    west, south, east, north = bbox
    mid = math.radians((south + north) / 2)
    height = math.radians(north - south) * EARTH_RADIUS_METERS / 1000
    width = math.radians(east - west) * EARTH_RADIUS_METERS * math.cos(mid) / 1000
    return math.pi / 4 * width * height


def circle_box(lat: float, lng: float, meters: float) -> tuple[float, float, float, float]:
    d_lat = math.degrees(meters / EARTH_RADIUS_METERS)
    d_lng = d_lat / max(0.1, math.cos(math.radians(lat)))
    return (
        round(lng - d_lng, 4),
        round(lat - d_lat, 4),
        round(lng + d_lng, 4),
        round(lat + d_lat, 4),
    )


def describe_city(
    slug: str,
    relation_data: Mapping[str, Any],
    country_data: Mapping[str, Any],
    area: float | None,
) -> City:
    """A City from Overpass's answers to ``relation_query`` and ``country_query``.

    ``area`` is the boundary's area in km² from Wikidata, when it has one.
    """
    relation = relation_id(slug)
    boundary, (lat, lng) = _boundary(slug, relation_data)
    tags = boundary.get("tags", {})
    name = tags.get("name:en") or tags.get("name")
    if not name or relation is None:
        raise ValueError(f"OSM relation {slug} has no name")
    b = boundary["bounds"]
    bbox = (b["minlon"], b["minlat"], b["maxlon"], b["maxlat"])
    country = _country(country_data)
    if (area if area is not None else box_area_km2(bbox)) > MAX_WHOLE_AREA_KM2:
        return City(
            slug=slug,
            name=name,
            boundary_relation_ids=(relation,),
            bbox=circle_box(lat, lng, CIRCLE_METERS),
            country=country,
            circle=(round(lat, 5), round(lng, 5), CIRCLE_METERS),
        )
    west, south, east, north = (round(v, 4) for v in bbox)
    return City(slug, name, (relation,), (west, south, east, north), country)


def _boundary(slug: str, relation_data: Mapping[str, Any]) -> tuple[dict, tuple[float, float]]:
    """The boundary relation and the city's centre: its centre node, else the box's middle."""
    elements = relation_data["elements"]
    boundary = next((e for e in elements if e["type"] == "relation"), None)
    if boundary is None:
        raise ValueError(f"OSM relation {slug} not found")
    centre = next((e for e in elements if e["type"] == "node"), None)
    if centre:
        return boundary, (centre["lat"], centre["lon"])
    b = boundary["bounds"]
    return boundary, ((b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2)


def _country(country_data: Mapping[str, Any]) -> str:
    for element in country_data.get("elements", []):
        tags = element.get("tags", {})
        code = tags.get("ISO3166-1:alpha2") or tags.get("ISO3166-1")
        if code and len(code) == 2:
            return code.upper()
    raise ValueError("no country found at the city's centre")


def load_city(slug: str, raw_dir: Path | None = None, get: GetJson = get_json) -> City:
    """The on-demand city ``slug``, described from OSM the first time and cached after that."""
    cache_dir = (raw_dir or RAW_DIR) / slug
    cached = cache_dir / "city.json"
    if cached.exists():
        data = json.loads(cached.read_text(encoding="utf-8"))
        return City(
            slug=data["slug"],
            name=data["name"],
            boundary_relation_ids=tuple(data["boundary_relation_ids"]),
            bbox=tuple(data["bbox"]),
            country=data["country"],
            circle=tuple(data["circle"]) if data.get("circle") else None,
        )
    relation = relation_id(slug)
    if relation is None:
        raise ValueError(f"not an OSM relation slug: {slug!r}")
    relation_data = fetch(relation_query(relation), cache_dir / "relation.json")
    boundary, (lat, lng) = _boundary(slug, relation_data)
    country_data = fetch(country_query(lat, lng), cache_dir / "country.json")
    qid = boundary.get("tags", {}).get("wikidata", "")
    area = None
    if qid:
        entity = entities([qid], "claims", get).get(qid)
        area = area_km2(entity) if entity else None
    city = describe_city(slug, relation_data, country_data, area)
    cache_dir.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps(asdict(city), ensure_ascii=False, indent=1) + "\n")
    return city
