from wonderlust_packs.must_see import MUST_SEE, main, mark_must_see
from wonderlust_packs.pack import serialize


def pack_with(*osm_ids: str) -> dict:
    return {"id": "prague@v1", "places": [{"osmId": osm_id} for osm_id in osm_ids]}


def test_marks_listed_places_only() -> None:
    pack = pack_with("way/1", "node/2")
    assert mark_must_see(pack, frozenset({"node/2"})) == []
    assert "mustSee" not in pack["places"][0]
    assert pack["places"][1]["mustSee"] is True


def test_reports_ids_missing_from_the_pack() -> None:
    assert mark_must_see(pack_with("way/1"), frozenset({"node/9"})) == ["node/9"]


def test_cli_fails_when_a_listed_place_is_missing(tmp_path) -> None:
    path = tmp_path / "prague.v1.json"
    path.write_bytes(serialize(pack_with("node/1")))
    assert main(["prague", str(path)]) == 1


def test_prague_list_is_small_and_uses_osm_ids() -> None:
    ids = MUST_SEE["prague"]
    assert 10 <= len(ids) <= 20
    assert all(i.split("/")[0] in {"node", "way", "relation"} for i in ids)


def test_cli_rewrites_a_pack_file(tmp_path) -> None:
    path = tmp_path / "prague.v1.json"
    path.write_bytes(serialize(pack_with(*sorted(MUST_SEE["prague"]), "node/1")))
    assert main(["prague", str(path)]) == 0
    text = path.read_text(encoding="utf-8")
    assert text.count('"mustSee":true') == len(MUST_SEE["prague"])
