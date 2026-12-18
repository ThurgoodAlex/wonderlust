"""The full build, with fake storage and fake tools (no AWS, no network, no osmium or Java)."""

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

import pytest

from wonderlust_packs import full_build
from wonderlust_packs.cities import City
from wonderlust_packs.full_build import FullBuildError, download_command
from wonderlust_packs.full_build import full_build as build

LISBON = City("r5400890", "Lisbon", (5400890,), (-9.23, 38.69, -9.09, 38.8), "PT")
NOW = lambda: datetime(2026, 12, 17, 6, 0, 0, tzinfo=UTC)  # noqa: E731
QUICK_INFO = {
    "id": "r5400890",
    "name": "Lisbon",
    "stage": "quick",
    "pack": "cities/r5400890/q.json",
}


class FakePorts:
    def __init__(self, raw_files: int = 3, quick: dict | None = QUICK_INFO) -> None:
        self.raw_files = raw_files
        self.quick = quick
        self.objects: dict[str, tuple[bytes, str, str]] = {}
        self.uploads: dict[str, str] = {}
        self.states: list[dict] = []

    def put_object(self, key: str, body: bytes, content_type: str, cache_control: str) -> None:
        self.objects[key] = (body, content_type, cache_control)

    def set_state(self, slug: str, **fields: str | int) -> None:
        self.states.append(fields)

    def start_full_build(self, slug: str) -> None:
        raise AssertionError("a full build doesn't start another")

    def download_raw(self, slug: str, target: Path) -> int:
        return self.raw_files

    def upload_file(self, key: str, path: Path, content_type: str, cache_control: str) -> None:
        self.uploads[key] = path.name

    def read_object(self, key: str) -> bytes | None:
        return json.dumps(self.quick).encode() if self.quick else None


def test_download_gives_up_on_a_stalled_connection() -> None:
    command = download_command("https://example.org/x.pbf", Path("x.pbf"))
    assert command[command.index("--speed-limit") + 1] == "1000000"
    assert command[command.index("--speed-time") + 1] == "60"
    assert command[-1] == "https://example.org/x.pbf"


def test_a_city_with_no_quick_places_is_marked_not_upgraded(tmp_path: Path) -> None:
    ports = FakePorts(raw_files=0)
    ran: list[Sequence[str]] = []
    assert build("r5400890", ports, tmp_path, ran.append, NOW) is False
    assert ran == []
    assert [s["upgrade"] for s in ports.states] == ["building", "failed"]


def test_a_failing_step_keeps_the_quick_pack(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(full_build, "get_city", lambda _slug: LISBON)
    monkeypatch.setattr(full_build.geofabrik, "load_index", lambda _path: [])
    ports = FakePorts()
    assert build("r5400890", ports, tmp_path, lambda _c: None, NOW) is False
    assert ports.states[-1]["upgrade"] == "failed"
    assert "stage" not in ports.states[-1]
    assert ports.objects == {}


def test_a_full_build_swaps_in_the_routed_pack_and_the_map(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    build_dir = tmp_path / "build"
    build_dir.mkdir()
    monkeypatch.setattr(full_build, "BUILD_DIR", build_dir)
    monkeypatch.setattr(full_build, "RAW_DIR", build_dir / "raw")
    monkeypatch.setattr(full_build, "get_city", lambda _slug: LISBON)
    ring = [[-10, 36], [-6, 36], [-6, 42], [-10, 42], [-10, 36]]
    region = {
        "properties": {"id": "portugal", "name": "Portugal", "urls": {"pbf": "https://x/pt.pbf"}},
        "geometry": {"type": "Polygon", "coordinates": [ring]},
    }
    monkeypatch.setattr(full_build.geofabrik, "load_index", lambda _path: [region])
    pack = {"city": "Lisbon", "places": []}

    def cli_main(argv: list[str]) -> int:
        (build_dir / "r5400890.v1.json").write_text(json.dumps(pack))
        return 0

    monkeypatch.setattr(full_build.cli, "main", cli_main)
    monkeypatch.setattr(full_build.describe, "main", lambda _argv: 0)
    monkeypatch.setattr(full_build.must_see, "main", lambda _argv: 0)
    monkeypatch.setattr(full_build, "check_pack", lambda _pack, routed: [])

    def walk_main(_argv: list[str]) -> int:
        (build_dir / "r5400890.v1.walk.json").write_text("{}")
        return 0

    monkeypatch.setattr(full_build.walkgraph, "main", walk_main)
    commands: list[Sequence[str]] = []

    def run(command: Sequence[str]) -> None:
        commands.append(command)
        # The tools write their outputs; fake just enough of them for the build to carry on.
        if command[0] == "curl":
            Path(command[command.index("-o") + 1]).write_bytes(b"pbf")
        elif command[0] == "osmium" or command[0] == "java":
            flag = "--output=" if command[0] == "java" else "-o"
            target = next(
                (c.removeprefix(flag) if flag.endswith("=") else command[i + 1])
                for i, c in enumerate(command)
                if c.startswith(flag)
            )
            Path(target).parent.mkdir(parents=True, exist_ok=True)
            Path(target).write_bytes(b"x")

    ports = FakePorts()
    assert build("r5400890", ports, tmp_path, run, NOW) is True

    assert ports.uploads == {
        "cities/r5400890/20261217060000.v1.json": "r5400890.v1.json",
        "cities/r5400890/20261217060000.v1.pmtiles": "r5400890.v1.pmtiles",
        "cities/r5400890/20261217060000.v1.walk.json": "r5400890.v1.walk.json",
    }
    info = json.loads(ports.objects["cities/r5400890/city.json"][0])
    assert info["stage"] == "full"
    assert info["pack"] == "cities/r5400890/20261217060000.v1.json"
    assert info["tiles"] == "cities/r5400890/20261217060000.v1.pmtiles"
    assert info["walk"] == "cities/r5400890/20261217060000.v1.walk.json"
    assert info["name"] == "Lisbon"
    assert ports.states[-1] == {
        "stage": "full",
        "upgrade": "done",
        "build": "20261217060000",
        "updatedAt": "2026-12-17T06:00:00Z",
    }
    tools = [c[0] for c in commands]
    assert tools[0] == "curl"
    assert "java" in tools
    assert any(c[:2] == ["osmium", "getid"] for c in commands)


def test_a_pack_that_fails_the_gate_is_not_published(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    build_dir = tmp_path / "build"
    build_dir.mkdir()
    monkeypatch.setattr(full_build, "BUILD_DIR", build_dir)
    monkeypatch.setattr(full_build, "RAW_DIR", build_dir / "raw")
    monkeypatch.setattr(full_build, "get_city", lambda _slug: LISBON)
    ring = [[-10, 36], [-6, 36], [-6, 42], [-10, 42], [-10, 36]]
    region = {
        "properties": {"id": "pt", "name": "Portugal", "urls": {"pbf": "https://x/pt.pbf"}},
        "geometry": {"type": "Polygon", "coordinates": [ring]},
    }
    monkeypatch.setattr(full_build.geofabrik, "load_index", lambda _path: [region])
    monkeypatch.setattr(full_build.cli, "main", lambda _argv: 0)
    (build_dir / "r5400890.v1.json").write_text('{"places":[]}')
    monkeypatch.setattr(full_build.describe, "main", lambda _argv: 0)
    monkeypatch.setattr(full_build.must_see, "main", lambda _argv: 0)
    monkeypatch.setattr(
        full_build, "check_pack", lambda _pack, routed: ["walking routes for only 40% of places"]
    )

    def run(command: Sequence[str]) -> None:
        if command[0] == "curl":
            Path(command[command.index("-o") + 1]).write_bytes(b"pbf")
        elif command[0] == "osmium":
            Path(command[command.index("-o") + 1]).write_bytes(b"x")

    ports = FakePorts()
    assert build("r5400890", ports, tmp_path, run, NOW) is False
    assert ports.uploads == {}
    assert ports.objects == {}
    assert ports.states[-1]["upgrade"] == "failed"


def test_full_build_error_names_the_tool() -> None:
    with pytest.raises(FullBuildError, match="false failed"):
        full_build.run_command(["false"])


def test_a_city_without_a_footpath_graph_is_still_upgraded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    build_dir = tmp_path / "build"
    build_dir.mkdir()
    monkeypatch.setattr(full_build, "BUILD_DIR", build_dir)
    monkeypatch.setattr(full_build.walkgraph, "main", lambda _argv: 1)
    assert full_build._build_walk_graph("r5400890", tmp_path / "walking.opl") is None
