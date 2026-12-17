"""The automatic quality gate for on-demand packs."""

import json
from pathlib import Path

from wonderlust_packs.quality import MIN_FOOD, MIN_MUST_SEES, MIN_PLACES, check_pack, main


def place(i: int, category: str, *, must_see: bool = False, walk: bool = True) -> dict:
    entry = {
        "osmId": f"node/{i}",
        "name": f"Place {i}",
        "category": category,
        "openingHours": None,
        "hours": None,
        "walk": [0, 100] if walk else [],
    }
    if must_see:
        entry["mustSee"] = True
    return entry


def city(places: list[dict]) -> dict:
    return {"city": "Testville", "places": places}


def good_places() -> list[dict]:
    food = [place(i, "restaurant") for i in range(MIN_FOOD)]
    sights = [place(100 + i, "museum", must_see=True) for i in range(MIN_MUST_SEES)]
    rest = [place(1000 + i, "park") for i in range(MIN_PLACES)]
    return food + sights + rest


def test_a_good_pack_passes() -> None:
    assert check_pack(city(good_places()), routed=True) == []


def test_thin_cities_fail_with_readable_reasons() -> None:
    problems = check_pack(city([place(1, "park")]), routed=False)
    assert any("places to visit" in p for p in problems)
    assert any("cafés and restaurants" in p for p in problems)
    assert any("well-known sights" in p for p in problems)


def test_unreadable_hours_fail() -> None:
    places = good_places()
    for p in places:
        p["openingHours"] = "whenever"
    assert any("opening hours" in p for p in check_pack(city(places), routed=False))


def test_quick_packs_need_no_routes_but_full_packs_do() -> None:
    places = [{**p, "walk": []} for p in good_places()]
    assert check_pack(city(places), routed=False) == []
    assert any("walking routes" in p for p in check_pack(city(places), routed=True))


def test_cli_exit_code(tmp_path: Path) -> None:
    path = tmp_path / "pack.json"
    path.write_text(json.dumps(city(good_places())))
    assert main([str(path), "--routed"]) == 0
    path.write_text(json.dumps(city([])))
    assert main([str(path)]) == 1
