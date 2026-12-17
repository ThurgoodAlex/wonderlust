"""Station lists and lookup, from hand-written Overpass-shaped inputs (no network)."""

import json
from pathlib import Path

import pytest

from wonderlust_packs import stations
from wonderlust_packs.cities import CITIES, City, get_city
from wonderlust_packs.pack import serialize
from wonderlust_packs.stations import (
    STATIONS,
    auto_stations_query,
    pick_stations,
    rank_stations,
    stations_query,
)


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


def test_on_demand_cities_rank_stations_by_wikipedia_editions() -> None:
    def station(kind: str, osm_id: int, name: str, qid: str) -> dict:
        found = element(kind, osm_id, name, 38.7, -9.1)
        found["tags"]["wikidata"] = qid
        return found

    elements = [
        station("node", 5, "Cais do Sodré", "Q3"),
        station("way", 2, "Santa Apolónia", "Q1"),
        station("node", 3, "Santa Apolónia", "Q1"),  # same station as a node: preferred
        station("node", 4, "Oriente", "Q2"),
        station("node", 6, "Oriente bus terminal", "Q2"),  # same item, other name
        station("node", 7, "Halt", "Q9"),  # no Wikipedia article
    ]
    editions = {"Q1": 30, "Q2": 40, "Q3": 10, "Q9": 0}
    assert [s["name"] for s in rank_stations(elements, editions)] == [
        "Oriente",
        "Santa Apolónia",
        "Cais do Sodré",
    ]
    assert rank_stations(elements, editions)[1]["osmId"] == "node/3"


def test_on_demand_cities_query_stations_with_wikidata(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    lisbon = City("r5400890", "Lisbon", (5400890,), (-9.23, 38.69, -9.09, 38.8), "PT")
    assert '["wikidata"](area.city)' in auto_stations_query(lisbon)
    found = [element("node", 1, "Oriente", 38.77, -9.1)]
    found[0]["tags"]["wikidata"] = "Q2"
    monkeypatch.setattr(stations, "fetch", lambda *_a, **_k: {"elements": found})
    monkeypatch.setattr(stations, "wikipedia_editions", lambda qids, _get: dict.fromkeys(qids, 5))
    picked, missing = stations.fetch_stations(lisbon, tmp_path, refresh=False)
    assert [s["name"] for s in picked] == ["Oriente"]
    assert missing == []
