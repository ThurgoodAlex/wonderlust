"""Station lists and lookup, from hand-written Overpass-shaped inputs (no network)."""

import json
from pathlib import Path

import pytest

from wonderlust_packs import stations
from wonderlust_packs.cities import CITIES, get_city
from wonderlust_packs.pack import serialize
from wonderlust_packs.stations import STATIONS, pick_stations, stations_query


def element(kind: str, osm_id: int, name: str, lat: float, lng: float) -> dict:
    position = {"lat": lat, "lon": lng} if kind == "node" else {"center": {"lat": lat, "lon": lng}}
    return {"type": kind, "id": osm_id, "tags": {"name": name}, **position}


def test_every_city_lists_its_stations() -> None:
    assert set(STATIONS) == set(CITIES)
    assert all(1 <= len(names) <= 4 for names in STATIONS.values())


def test_picks_one_element_per_name_in_list_order() -> None:
    names = ("Main", "East")
    elements = [
        element("way", 5, "East", 1.0, 2.0),
        element("way", 3, "Main", 1.123456, 2.0),
        element("node", 9, "Main", 1.5, 2.5),
        element("node", 1, "Elsewhere", 0.0, 0.0),
    ]
    assert pick_stations(elements, names) == [
        {"osmId": "node/9", "name": "Main", "lat": 1.5, "lng": 2.5},
        {"osmId": "way/5", "name": "East", "lat": 1.0, "lng": 2.0},
    ]


def test_query_is_limited_to_the_city_and_rail_or_coach() -> None:
    query = stations_query(get_city("vienna"), ("Wien Hauptbahnhof",))
    assert "area(id:3600109166)" in query
    assert '"railway"="station"' in query
    assert '"amenity"="bus_station"' in query
    assert "subway" in query


def test_cli_writes_stations_and_country(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    found = [element("node", 7, name, 48.0, 16.0 + i) for i, name in enumerate(STATIONS["vienna"])]
    monkeypatch.setattr(stations, "fetch", lambda *_args, **_kw: {"elements": found})
    path = tmp_path / "vienna.v1.json"
    path.write_bytes(serialize({"id": "vienna@v1", "places": []}))
    assert stations.main(["vienna", str(path), "--cache", str(tmp_path)]) == 0
    pack = json.loads(path.read_text(encoding="utf-8"))
    assert pack["country"] == "AT"
    assert [s["name"] for s in pack["stations"]] == list(STATIONS["vienna"])


def test_cli_fails_when_a_station_is_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(stations, "fetch", lambda *_args, **_kw: {"elements": []})
    path = tmp_path / "salzburg.v1.json"
    path.write_bytes(serialize({"id": "salzburg@v1", "places": []}))
    assert stations.main(["salzburg", str(path), "--cache", str(tmp_path)]) == 1
