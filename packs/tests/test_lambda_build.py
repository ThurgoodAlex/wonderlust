"""The on-demand build Lambda, with fake storage and a fake builder (no AWS, no network)."""

import json
import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest

from wonderlust_packs import lambda_build
from wonderlust_packs.cities import City
from wonderlust_packs.lambda_build import BUSY, NOT_A_CITY, build_city


class FakePorts:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str, str]] = {}
        self.states: list[dict] = []
        self.started: list[str] = []
        self.start_error: Exception | None = None

    def put_object(self, key: str, body: bytes, content_type: str, cache_control: str) -> None:
        self.objects[key] = (body, content_type, cache_control)

    def set_state(self, slug: str, **fields: str | int) -> None:
        self.states.append({"slug": slug, **fields})

    def start_full_build(self, slug: str) -> None:
        if self.start_error:
            raise self.start_error
        self.started.append(slug)


LISBON = City("r5400890", "Lisbon", (5400890,), (-9.23, 38.69, -9.09, 38.8), "PT")
NOW = lambda: datetime(2026, 12, 17, 5, 0, 0, tzinfo=UTC)  # noqa: E731


@pytest.fixture(autouse=True)
def lisbon(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(lambda_build, "BUILD_DIR", tmp_path)
    monkeypatch.setattr(lambda_build, "get_city", lambda _slug: LISBON)
    return tmp_path


def test_publishes_the_pack_and_city_info(lisbon: Path) -> None:
    def run(argv: list[str]) -> int:
        assert argv == ["r5400890", "--quick", "--refresh"]
        (lisbon / "r5400890.v1.json").write_text('{"places":[]}')
        return 0

    ports = FakePorts()
    assert build_city("r5400890", ports, run, NOW) is True
    assert ports.objects["cities/r5400890/20261217050000.v1.json"][0] == b'{"places":[]}'
    assert "immutable" in ports.objects["cities/r5400890/20261217050000.v1.json"][2]
    info = json.loads(ports.objects["cities/r5400890/city.json"][0])
    assert info["name"] == "Lisbon"
    assert info["pack"] == "cities/r5400890/20261217050000.v1.json"
    assert info["stage"] == "quick"
    assert ports.objects["cities/r5400890/city.json"][2] == "no-cache"
    assert [s.get("status") for s in ports.states] == ["building", "ready", None]
    assert ports.states[1]["build"] == "20261217050000"
    assert ports.started == ["r5400890"]
    assert ports.states[-1]["upgrade"] == "queued"


def test_keeps_the_places_for_the_full_build(lisbon: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    raw = lisbon / "raw" / "r5400890"
    raw.mkdir(parents=True)
    (raw / "places.json").write_text('{"elements":[]}')
    (raw / "walking.opl").write_text("not kept")
    monkeypatch.setattr(lambda_build, "RAW_DIR", lisbon / "raw")

    def run(_argv: list[str]) -> int:
        (lisbon / "r5400890.v1.json").write_text('{"places":[]}')
        return 0

    ports = FakePorts()
    build_city("r5400890", ports, run, NOW)
    assert ports.objects["raw/r5400890/places.json"][0] == b'{"elements":[]}'
    assert "raw/r5400890/walking.opl" not in ports.objects


def test_a_full_build_that_cant_start_leaves_the_quick_pack_ready(lisbon: Path) -> None:
    def run(_argv: list[str]) -> int:
        (lisbon / "r5400890.v1.json").write_text('{"places":[]}')
        return 0

    ports = FakePorts()
    ports.start_error = RuntimeError("too many builds")
    assert build_city("r5400890", ports, run, NOW) is True
    assert ports.states[-1]["upgrade"] == "failed"
    assert "status" not in ports.states[-1]


def test_a_failed_quality_gate_is_reported_in_words(lisbon: Path) -> None:
    def run(_argv: list[str]) -> int:
        print("Quality check failed: only 3 places to visit (needs 150)", file=sys.stderr)
        print("Quality check failed: only 0 well-known sights (needs 5)", file=sys.stderr)
        return 1

    ports = FakePorts()
    assert build_city("r5400890", ports, run, NOW) is False
    assert ports.objects == {}
    last = ports.states[-1]
    assert last["status"] == "failed"
    assert last["reason"] == (
        "Not enough to plan with yet: only 3 places to visit (needs 150); "
        "only 0 well-known sights (needs 5)."
    )


@pytest.mark.parametrize(
    ("error", "reason"),
    [
        (RuntimeError("Overpass request failed after 6 tries"), BUSY),
        (ValueError("OSM relation r1 not found"), NOT_A_CITY),
        (KeyError("surprise"), "Something went wrong setting this city up."),
    ],
)
def test_errors_become_short_reasons(error: Exception, reason: str) -> None:
    def run(_argv: list[str]) -> int:
        raise error

    ports = FakePorts()
    assert build_city("r5400890", ports, run, NOW) is False
    assert ports.states[-1]["reason"] == reason


def test_handler_builds_only_newly_queued_cities(monkeypatch: pytest.MonkeyPatch) -> None:
    built: list[str] = []
    monkeypatch.setattr(lambda_build, "AwsPorts", lambda: FakePorts())
    monkeypatch.setattr(lambda_build, "build_city", lambda slug, _ports: built.append(slug))

    def record(slug: str, status: str) -> dict:
        return {"dynamodb": {"NewImage": {"PK": {"S": f"CITY#{slug}"}, "status": {"S": status}}}}

    lambda_build.handler(
        {"Records": [record("r1", "queued"), record("r2", "building"), record("r3", "ready")]}
    )
    assert built == ["r1"]
