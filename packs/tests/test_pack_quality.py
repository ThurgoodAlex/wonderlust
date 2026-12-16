"""Checks on the committed city packs (web/public/packs), not on builder code.

A city's must-sees come from an automatic ranking, so this is what catches a ranking or
builder change that loses the sights every guidebook leads with. Each pattern matches a
must-see's OSM name or its English Wikipedia title. Keep the lists to undisputed icons.
"""

import json
import re
from pathlib import Path

import pytest

PACKS = Path(__file__).resolve().parents[2] / "web" / "public" / "packs"

ICONS: dict[str, tuple[str, ...]] = {
    "prague": (
        r"Prague Castle",
        r"Charles Bridge",
        r"Astronomical Clock",
        r"St\.? Vitus Cathedral",
        r"Old Town Square",
        r"Church of Our Lady before Týn",
        r"Vyšehrad",
    ),
    "vienna": (
        r"Schönbrunn Palace",
        r"St\.? Stephen's Cathedral",
        r"Hofburg",
        r"Belvedere",
        r"Kunsthistorisches Museum",
        r"Vienna State Opera",
    ),
    "salzburg": (
        r"Hohensalzburg",
        r"Salzburg Cathedral",
        r"Mirabell",
        r"Mozart's Birthplace",
        r"Hellbrunn",
    ),
    "munich": (
        r"Marienplatz",
        r"Frauenkirche",
        r"Englischer Garten",
        r"BMW (Museum|Welt)",
        r"Nymphenburg Palace",
        r"Deutsches Museum",
        r"Viktualienmarkt",
    ),
    "new-york": (
        r"Central Park",
        r"Metropolitan Museum of Art",
        r"Statue of Liberty",
        r"Empire State Building",
        r"Brooklyn Bridge",
        r"Times Square",
        r"9/11 Memorial|September 11 Memorial",
        r"Museum of Modern Art|MoMA",
    ),
}


def must_sees(city: str) -> list[dict]:
    pack = json.loads((PACKS / f"{city}.v1.json").read_text(encoding="utf-8"))
    return [place for place in pack["places"] if place.get("mustSee")]


def names_of(place: dict) -> list[str]:
    return [place["name"], (place.get("about") or {}).get("title") or ""]


@pytest.mark.parametrize("city", sorted(ICONS))
def test_must_sees_include_the_city_icons(city: str) -> None:
    names = [name for place in must_sees(city) for name in names_of(place)]
    missing = [
        icon for icon in ICONS[city] if not any(re.search(icon, n, re.IGNORECASE) for n in names)
    ]
    assert not missing, f"{city} must-sees miss {missing}"


@pytest.mark.parametrize("city", sorted(ICONS))
def test_must_see_lists_are_a_short_list(city: str) -> None:
    assert 12 <= len(must_sees(city)) <= 25
