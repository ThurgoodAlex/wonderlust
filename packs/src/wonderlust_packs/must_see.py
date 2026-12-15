"""``mark-must-see <city> <pack.json>``: flag a city's curated must-see places in a pack.

OSM tags can't tell Prague Castle from a minor palace, so each city has a short, reviewed list
of real OSM elements that a first-time visitor would expect (PRD open question 3: a small
curated overlay). The engine gives them a score bonus that shows in their ``why``. Run this on
an existing pack to update it without a rebuild; ``build-pack`` applies it too.
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from .pack import serialize

MUST_SEE: dict[str, frozenset[str]] = {
    "prague": frozenset(
        {
            "way/1568419131",  # Pražský hrad (Prague Castle)
            "way/1568419039",  # Katedrála svatého Víta (St Vitus Cathedral)
            "node/4172786092",  # Zlatá ulička (Golden Lane)
            "way/4053134",  # Karlův most (Charles Bridge)
            "way/839278890",  # Staroměstská mostecká věž (Old Town Bridge Tower)
            "node/4748580936",  # Staroměstský orloj (Astronomical Clock)
            "way/255771323",  # Staroměstská radnice (Old Town Hall)
            "way/379512802",  # Matka Boží před Týnem (Týn Church)
            "way/27124370",  # Prašná brána (Powder Tower)
            "way/27376006",  # Staronová synagoga (Old-New Synagogue)
            "way/27376003",  # Starý židovský hřbitov (Old Jewish Cemetery)
            "way/7645355",  # svatý Mikuláš, Malá Strana (St Nicholas Church)
            "way/629201841",  # Lennonova zeď (Lennon Wall)
            "relation/19469326",  # Valdštejnská zahrada (Wallenstein Garden)
            "way/7645353",  # Petřínská rozhledna (Petřín Lookout Tower)
            "relation/6268801",  # Strahovský klášter (Strahov Monastery)
            "relation/8001448",  # Vyšehrad
            "relation/85291",  # Národní muzeum (National Museum)
        }
    ),
}


def mark_must_see(pack: dict[str, Any], osm_ids: frozenset[str]) -> list[str]:
    """Set ``mustSee: true`` on the listed places. Returns listed ids missing from the pack."""
    for place in pack["places"]:
        if place["osmId"] in osm_ids:
            place["mustSee"] = True
    present = {place["osmId"] for place in pack["places"]}
    return sorted(osm_ids - present)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="mark-must-see", description=__doc__)
    parser.add_argument("city", help="city slug, e.g. prague")
    parser.add_argument("pack", type=Path, help="pack JSON to update in place")
    args = parser.parse_args(argv)
    pack = json.loads(args.pack.read_text(encoding="utf-8"))
    missing = mark_must_see(pack, MUST_SEE.get(args.city, frozenset()))
    if missing:
        # Fail rather than silently drop a sight: the list needs updating for this pack.
        print(f"must-see places not in {pack.get('id')}: {', '.join(missing)}", file=sys.stderr)
        return 1
    args.pack.write_bytes(serialize(pack))
    return 0


if __name__ == "__main__":
    sys.exit(main())
