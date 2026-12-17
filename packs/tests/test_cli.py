"""End-to-end build from cached Overpass responses (hand-written test inputs, no network)."""

import json
from pathlib import Path

import pytest

from wonderlust_packs import cli


def node(osm_id: int, lat: float, lng: float, **tags: str) -> dict:
    return {"type": "node", "id": osm_id, "lat": lat, "lon": lng, "tags": tags}


@pytest.fixture
def build_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(cli, "BUILD_DIR", tmp_path)
    raw = tmp_path / "raw" / "prague"
    raw.mkdir(parents=True)
    places = {
        "osm3s": {"timestamp_osm_base": "2026-12-14T00:00:00Z"},
        "elements": [
            node(1, 50.0, 14.0, name="Museum", tourism="museum"),
            node(2, 50.0, 14.002, name="Café", amenity="cafe", opening_hours="24/7"),
            node(3, 50.0, 14.001, name="Centre", place="suburb"),
        ],
    }
    (raw / "places.json").write_text(json.dumps(places))
    stations = {"elements": [node(4, 50.001, 14.0, name="Praha hlavní nádraží", railway="station")]}
    (raw / "stations.json").write_text(json.dumps(stations))
    (raw / "walking.opl").write_text(
        "n10 v1 dV c1 t2026-01-01T00:00:00Z i1 u T x14.0 y50.0\n"
        "n11 v1 dV c1 t2026-01-01T00:00:00Z i1 u T x14.002 y50.0\n"
        "w20 v1 dV c1 t2026-01-01T00:00:00Z i1 u Thighway=footway Nn10,n11\n"
    )
    return tmp_path


def test_builds_pack_from_cache(build_dir: Path, tmp_path: Path) -> None:
    out = tmp_path / "public"
    assert cli.main(["prague", "--out", str(out)]) == 0
    pack = json.loads((build_dir / "prague.v1.json").read_text())
    assert (out / "prague.v1.json").read_bytes() == (build_dir / "prague.v1.json").read_bytes()
    assert [p["name"] for p in pack["places"]] == ["Museum", "Café"]
    assert pack["neighborhoods"] == [{"name": "Centre", "lat": 50.0, "lng": 14.001}]
    assert pack["places"][0]["walk"] == [1, 143]
    assert pack["country"] == "CZ"
    assert pack["stations"] == [
        {"osmId": "node/4", "name": "Praha hlavní nádraží", "lat": 50.001, "lng": 14.0}
    ]


def test_missing_walking_network_fails(build_dir: Path) -> None:
    (build_dir / "raw" / "prague" / "walking.opl").unlink()
    assert cli.main(["prague"]) == 1


def test_print_bbox(capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main(["prague", "--print-bbox"]) == 0
    assert capsys.readouterr().out.strip() == "14.22,49.94,14.71,50.18"


def test_unknown_city(build_dir: Path) -> None:
    with pytest.raises(ValueError, match="unknown city"):
        cli.main(["atlantis"])


def test_quick_pack_for_an_on_demand_city(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from wonderlust_packs import relation, stations
    from wonderlust_packs.must_see import Fame

    monkeypatch.setattr(cli, "BUILD_DIR", tmp_path)
    monkeypatch.setattr(relation, "RAW_DIR", tmp_path / "raw")
    raw = tmp_path / "raw" / "r5400890"
    raw.mkdir(parents=True)
    (raw / "city.json").write_text(
        json.dumps(
            {
                "slug": "r5400890",
                "name": "Lisbon",
                "boundary_relation_ids": [5400890],
                "bbox": [-9.23, 38.69, -9.09, 38.8],
                "country": "PT",
                "circle": None,
            }
        )
    )
    sights = [
        node(i, 38.7, -9.1 + i / 1e4, name=f"Sight {i}", tourism="museum") for i in range(200)
    ]
    for sight in sights[:6]:
        sight["tags"]["wikidata"] = f"Q{sight['id'] + 1}"
    food = [node(1000 + i, 38.71, -9.1, name=f"Tasca {i}", amenity="restaurant") for i in range(20)]
    places = {
        "osm3s": {"timestamp_osm_base": "2026-12-17T00:00:00Z"},
        "elements": [*sights, *food, node(5000, 38.7, -9.1, name="Baixa", place="quarter")],
    }
    (raw / "places.json").write_text(json.dumps(places))
    station = node(6000, 38.77, -9.1, name="Oriente", railway="station", wikidata="Q99")
    (raw / "stations.json").write_text(json.dumps({"elements": [station]}))
    monkeypatch.setattr(stations, "wikipedia_editions", lambda qids, _get: dict.fromkeys(qids, 9))

    def fame(places: list, tags: dict, _get: object) -> dict:
        return {
            p["osmId"]: Fame(tags[p["osmId"]]["wikidata"], 50, 6000, False, 10, True)
            for p in places
            if "wikidata" in tags[p["osmId"]]
        }

    monkeypatch.setattr(cli, "fetch_fame", fame)
    assert cli.main(["r5400890", "--quick"]) == 0
    pack = json.loads((tmp_path / "r5400890.v1.json").read_text())
    assert pack["id"] == "r5400890@v1"
    assert pack["city"] == "Lisbon"
    assert pack["walking"]["neighborsPerPlace"] == 0
    assert all(p["walk"] == [] for p in pack["places"])
    assert sum(1 for p in pack["places"] if p.get("mustSee")) == 6
    assert pack["places"][0]["kind"] == "Museum"
    assert [s["name"] for s in pack["stations"]] == ["Oriente"]
    assert pack["country"] == "PT"
    assert (raw / "fame.json").exists()


def test_quick_pack_fails_the_quality_gate_for_a_thin_city(
    build_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(cli, "fetch_fame", lambda *_a: {})
    assert cli.main(["prague", "--quick"]) == 1
