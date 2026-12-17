"""Describing an on-demand city from its OSM relation (hand-written answers, no network)."""

import json
from pathlib import Path

import pytest

from wonderlust_packs import relation
from wonderlust_packs.cities import get_city, relation_id
from wonderlust_packs.overpass import places_query
from wonderlust_packs.relation import (
    CIRCLE_METERS,
    area_km2,
    box_area_km2,
    describe_city,
    load_city,
)

LISBON = {
    "elements": [
        {
            "type": "relation",
            "id": 5400890,
            "bounds": {"minlat": 38.69, "minlon": -9.23, "maxlat": 38.80, "maxlon": -9.09},
            "tags": {"name": "Lisboa", "name:en": "Lisbon", "wikidata": "Q597"},
        },
        {"type": "node", "id": 1, "lat": 38.7077, "lon": -9.1366, "tags": {"name": "Lisboa"}},
    ]
}
PORTUGAL = {"elements": [{"type": "area", "id": 1, "tags": {"ISO3166-1": "PT"}}]}


def test_relation_slugs() -> None:
    assert relation_id("r5400890") == 5400890
    assert relation_id("prague") is None
    assert relation_id("r12x") is None


def test_describes_a_city_covered_whole() -> None:
    city = describe_city("r5400890", LISBON, PORTUGAL, area=100.05)
    assert city.name == "Lisbon"
    assert city.country == "PT"
    assert city.boundary_relation_ids == (5400890,)
    assert city.bbox == (-9.23, 38.69, -9.09, 38.8)
    assert city.circle is None
    assert "area(id:3605400890);" in places_query(city)


def test_a_metro_sized_boundary_becomes_a_circle_around_the_centre() -> None:
    city = describe_city("r5400890", LISBON, PORTUGAL, area=2_194.0)
    assert city.circle == (38.7077, -9.1366, CIRCLE_METERS)
    assert f"(around:{CIRCLE_METERS},38.7077,-9.1366)" in places_query(city)
    west, south, east, north = city.bbox
    assert south < 38.7077 < north and west < -9.1366 < east
    assert box_area_km2(city.bbox) == pytest.approx(3.14159 * 9**2, rel=0.02)


def test_without_a_wikidata_area_the_box_decides() -> None:
    assert describe_city("r5400890", LISBON, PORTUGAL, area=None).circle is None


def test_country_is_required() -> None:
    with pytest.raises(ValueError, match="country"):
        describe_city("r5400890", LISBON, {"elements": []}, area=None)


def test_area_units() -> None:
    def entity(amount: str, unit: str) -> dict:
        value = {"amount": amount, "unit": f"http://www.wikidata.org/entity/{unit}"}
        snak = {"snaktype": "value", "datavalue": {"value": value}}
        return {"claims": {"P2046": [{"mainsnak": snak}]}}

    assert area_km2(entity("+100.05", "Q712226")) == pytest.approx(100.05)
    assert area_km2(entity("+302", "Q232291")) == pytest.approx(782.2, rel=0.01)
    assert area_km2(entity("+5000", "Q35852")) == pytest.approx(50)
    assert area_km2({"claims": {}}) is None


def test_load_city_describes_once_then_reads_the_cache(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    answers = iter([LISBON, PORTUGAL])
    monkeypatch.setattr(relation, "fetch", lambda *_a, **_k: next(answers))
    monkeypatch.setattr(relation, "entities", lambda *_a, **_k: {})
    city = load_city("r5400890", tmp_path)
    assert json.loads((tmp_path / "r5400890" / "city.json").read_text())["name"] == "Lisbon"
    # No answers left: a second load must come from the cache.
    assert load_city("r5400890", tmp_path) == city


def test_get_city_names_unknown_slugs() -> None:
    with pytest.raises(ValueError, match="r<OSM relation id>"):
        get_city("atlantis")
