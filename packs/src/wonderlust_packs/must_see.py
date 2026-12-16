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
    "vienna": frozenset(
        {
            "way/212496461",  # Stephansdom (St Stephen's Cathedral)
            "way/8756754",  # Schloss Schönbrunn
            "way/22893165",  # Gloriette
            "relation/3898175",  # Hofburg
            "way/5887599",  # Oberes Belvedere (Upper Belvedere)
            "node/60438337",  # Albertina
            "relation/20165",  # Kunsthistorisches Museum
            "relation/11187",  # Naturhistorisches Museum
            "way/8097595",  # Wiener Staatsoper (State Opera)
            "way/97979331",  # Riesenrad (Giant Ferris Wheel)
            "way/8097149",  # Karlskirche
            "way/134545546",  # Hundertwasserhaus
            "way/29320733",  # Naschmarkt
            "way/25371168",  # Secession
            "way/335982323",  # MuseumsQuartier
            "relation/11101",  # Rathaus (City Hall)
            "node/62626088",  # Spanische Hofreitschule (Spanish Riding School)
            "node/250063134",  # Kaisergruft (Imperial Crypt)
        }
    ),
    "salzburg": frozenset(
        {
            "way/58379993",  # Festung Hohensalzburg
            "way/239345806",  # Salzburger Dom (Salzburg Cathedral)
            "node/3751663549",  # DomQuartier
            "relation/324384",  # Schloss Mirabell
            "way/23045464",  # Mirabellgarten (Mirabell Gardens)
            "way/64132876",  # Mozarts Geburtshaus (Mozart's Birthplace)
            "node/268243633",  # Mozart Wohnhaus (Mozart Residence)
            "way/80652874",  # Stiftskirche Sankt Peter (St Peter's Abbey church)
            "way/255591474",  # Schloss Hellbrunn
            "node/321989753",  # Wasserspiele Hellbrunn (trick fountains)
            "way/23193071",  # Museum der Moderne (Mönchsberg)
            "way/100437127",  # Kollegienkirche
            "way/64204812",  # Franziskanerkirche
            "way/64942877",  # Stiftskirche Nonnberg (Nonnberg Abbey)
            "relation/9108485",  # Salzburg Museum, Neue Residenz
        }
    ),
    "munich": frozenset(
        {
            "relation/147095",  # Neues Rathaus (New Town Hall, Marienplatz)
            "way/225698612",  # Frauenkirche
            "way/228534603",  # St. Peter (Alter Peter)
            "relation/7456359",  # Residenz
            "way/159075298",  # Englischer Garten
            "node/292913056",  # Eisbachwelle (Eisbach surf wave)
            "way/18961351",  # Chinesischer Turm (Chinese Tower)
            "node/3189375851",  # Schloss Nymphenburg
            "way/240014249",  # Viktualienmarkt
            "node/11829267544",  # Hofbräuhaus
            "way/4647135",  # Alte Pinakothek
            "relation/3866522",  # Deutsches Museum
            "way/47515468",  # Sankt Johann Nepomuk (Asamkirche)
            "way/10053878",  # Olympiapark
            "way/15804929",  # BMW Welt
            "relation/5640807",  # Königsplatz
            "way/25505402",  # Feldherrnhalle
            "way/25514390",  # Theatinerkirche
        }
    ),
    "new-york": frozenset(
        {
            "way/32965412",  # Statue of Liberty
            "way/95161971",  # Ellis Island Immigration Museum
            "way/129835611",  # National September 11 Memorial & Museum
            "node/4097207416",  # One World Observatory
            "way/375157262",  # Brooklyn Bridge
            "way/56469108",  # Brooklyn Bridge Park
            "way/427818536",  # Central Park
            "relation/3698894",  # Metropolitan Museum of Art
            "way/388436810",  # American Museum of Natural History
            "way/170149134",  # Guggenheim Museum
            "way/278346578",  # MoMA
            "way/34633854",  # Empire State Building
            "relation/18351439",  # Rockefeller Center
            "way/266010379",  # Saint Patrick's Cathedral
            "way/265947358",  # Grand Central Terminal
            "way/265302076",  # New York Public Library (Stephen A. Schwarzman Building)
            "way/702540318",  # Times Square
            "relation/7141751",  # The High Line
            "way/264768896",  # Flatiron Building
            "way/22899302",  # Washington Square Park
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
