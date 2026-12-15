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
    walking = {
        "elements": [
            {"type": "node", "id": 10, "lat": 50.0, "lon": 14.0},
            {"type": "node", "id": 11, "lat": 50.0, "lon": 14.002},
            {"type": "way", "id": 20, "nodes": [10, 11], "tags": {"highway": "footway"}},
        ]
    }
    (raw / "places.json").write_text(json.dumps(places))
    (raw / "walking.json").write_text(json.dumps(walking))
    return tmp_path


def test_builds_pack_from_cache(build_dir: Path, tmp_path: Path) -> None:
    out = tmp_path / "public"
    assert cli.main(["prague", "--out", str(out)]) == 0
    pack = json.loads((build_dir / "prague.v1.json").read_text())
    assert (out / "prague.v1.json").read_bytes() == (build_dir / "prague.v1.json").read_bytes()
    assert [p["name"] for p in pack["places"]] == ["Museum", "Café"]
    assert pack["neighborhoods"] == [{"name": "Centre", "lat": 50.0, "lng": 14.001}]
    assert pack["places"][0]["walk"] == [1, 143]


def test_unknown_city(build_dir: Path) -> None:
    with pytest.raises(ValueError, match="unknown city"):
        cli.main(["atlantis"])
