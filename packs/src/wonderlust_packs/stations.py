"""``add-stations <city> <pack.json>``: add a city's main stations and country to a pack.

A travel day between two cities starts or ends at a station (ADR-017), so each pack carries a
short list of the city's main rail and coach stations, main one first. Curated cities have a
reviewed list of OSM names; this looks them up on Overpass inside the city and writes the real
OSM elements (id, name, position) into the pack. Any other city (ADR-019) gets its best-known
stations instead: those linked to a Wikidata item, ranked by how many Wikipedia editions have
an article on them, which puts a city's main station first. Stations are not places: the
planner never visits them.
Run it on an existing pack to update it without a rebuild; ``build-pack`` applies it too.
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from .cities import City, get_city
from .describe import GetJson, get_json
from .must_see import wikipedia_editions
from .overpass import fetch
from .pack import serialize

# Enough for a travel day to start at the main station or the one nearest the next city.
AUTO_STATION_COUNT = 3
# A station is often mapped as a node and as a building or site; prefer the node, then the
# lowest id, so a rerun picks the same element.
_TYPE_RANK = {"node": 0, "way": 1, "relation": 2}

STATIONS: dict[str, tuple[str, ...]] = {
    "prague": ("Praha hlavní nádraží", "Praha-Holešovice", "Praha Masarykovo nádraží"),
    "vienna": ("Wien Hauptbahnhof", "Wien Westbahnhof", "Wien Meidling"),
    "salzburg": ("Salzburg Hauptbahnhof",),
    "munich": ("München Hauptbahnhof", "München Ost", "München-Pasing"),
    "new-york": (
        "New York Penn Station",
        "Grand Central Terminal",
        "Port Authority Bus Terminal",
    ),
}


def stations_query(city: City, names: tuple[str, ...]) -> str:
    """Rail stations (not metro or tram stops) and coach stations with the listed names."""
    setup, scope = city.overpass_scope()
    pattern = "|".join(_escape(name) for name in names)
    return f"""[out:json][timeout:120];
{setup}
(
  nwr["railway"="station"]["station"!~"^(subway|light_rail|monorail|funicular)$"]["name"~"^({pattern})$"]{scope};
  nwr["amenity"="bus_station"]["name"~"^({pattern})$"]{scope};
);
out center tags qt;
"""


def auto_stations_query(city: City) -> str:
    """Rail and coach stations in the city that have a Wikidata item."""
    setup, scope = city.overpass_scope()
    return f"""[out:json][timeout:120];
{setup}
(
  nwr["railway"="station"]["station"!~"^(subway|light_rail|monorail|funicular)$"]["name"]["wikidata"]{scope};
  nwr["amenity"="bus_station"]["name"]["wikidata"]{scope};
);
out center tags qt;
"""


def rank_stations(
    elements: list[dict[str, Any]], editions: dict[str, int], count: int = AUTO_STATION_COUNT
) -> list[dict[str, Any]]:
    """The best-known stations, most Wikipedia editions first, one per Wikidata item and name."""

    def editions_of(element: dict[str, Any]) -> int:
        return editions.get(element.get("tags", {}).get("wikidata", ""), 0)

    ordered = sorted(
        elements, key=lambda e: (-editions_of(e), _TYPE_RANK.get(e["type"], 3), e["id"])
    )
    stations: list[dict[str, Any]] = []
    seen: set[str] = set()
    for element in ordered:
        tags = element.get("tags", {})
        name, qid = tags.get("name"), tags.get("wikidata")
        entry = _entry(element)
        if not name or not qid or editions_of(element) == 0 or entry is None:
            continue
        if name in seen or qid in seen:
            continue
        seen |= {name, qid}
        stations.append(entry)
        if len(stations) == count:
            break
    return stations


def pick_stations(elements: list[dict[str, Any]], names: tuple[str, ...]) -> list[dict[str, Any]]:
    """One OSM element per listed name, in list order. Missing names are left out."""
    found: dict[str, dict[str, Any]] = {}
    ordered = sorted(elements, key=lambda e: (_TYPE_RANK.get(e["type"], 3), e["id"]))
    for element in ordered:
        name = element.get("tags", {}).get("name")
        if name in names and name not in found and (entry := _entry(element)):
            found[name] = entry
    return [found[name] for name in names if name in found]


def _entry(element: dict[str, Any]) -> dict[str, Any] | None:
    """The pack entry for a station element, or None if it has no position."""
    lat = element.get("lat", element.get("center", {}).get("lat"))
    lng = element.get("lon", element.get("center", {}).get("lon"))
    if lat is None or lng is None:
        return None
    return {
        "osmId": f"{element['type']}/{element['id']}",
        "name": element["tags"]["name"],
        "lat": round(lat, 5),
        "lng": round(lng, 5),
    }


def add_stations(pack: dict[str, Any], city: City, stations: list[dict[str, Any]]) -> None:
    pack["country"] = city.country
    pack["stations"] = stations


def fetch_stations(
    city: City, cache_dir: Path, *, refresh: bool, get: GetJson = get_json
) -> tuple[list[dict], list[str]]:
    """The city's stations from Overpass, and the listed names it couldn't find."""
    names = STATIONS.get(city.slug, ())
    if not names:
        data = fetch(auto_stations_query(city), cache_dir / "stations.json", refresh=refresh)
        qids = sorted({e["tags"]["wikidata"] for e in data["elements"]})
        return rank_stations(data["elements"], wikipedia_editions(qids, get)), []
    data = fetch(stations_query(city, names), cache_dir / "stations.json", refresh=refresh)
    stations = pick_stations(data["elements"], names)
    missing = [name for name in names if name not in {s["name"] for s in stations}]
    return stations, missing


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="add-stations", description=__doc__)
    parser.add_argument("city", help="city slug, e.g. prague")
    parser.add_argument("pack", type=Path, help="pack JSON to update in place")
    parser.add_argument("--cache", type=Path, default=Path("build/raw"), help="Overpass cache")
    args = parser.parse_args(argv)
    city = get_city(args.city)
    stations, missing = fetch_stations(city, args.cache / city.slug, refresh=True)
    if missing or not stations:
        # Fail rather than plan travel days from the wrong place: the list needs a look.
        print(f"Stations not found in {city.name}: {', '.join(missing)}", file=sys.stderr)
        return 1
    pack = json.loads(args.pack.read_text(encoding="utf-8"))
    add_stations(pack, city, stations)
    args.pack.write_bytes(serialize(pack))
    for station in stations:
        print(f"{station['osmId']}  {station['name']}  {station['lat']}, {station['lng']}")
    return 0


def _escape(name: str) -> str:
    """Escape a name for an Overpass regex: dots, dashes and brackets match themselves."""
    return "".join(f"\\\\{c}" if c in r".^$*+?()[]{}|\\" else c for c in name)


if __name__ == "__main__":
    sys.exit(main())
