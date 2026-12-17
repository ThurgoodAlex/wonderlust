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

    def put_object(self, key: str, body: bytes, content_type: str, cache_control: str) -> None:
        self.objects[key] = (body, content_type, cache_control)

    def set_state(self, slug: str, **fields: str | int) -> None:
        self.states.append({"slug": slug, **fields})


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
    assert [s["status"] for s in ports.states] == ["building", "ready"]
    assert ports.states[-1]["build"] == "20261217050000"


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
