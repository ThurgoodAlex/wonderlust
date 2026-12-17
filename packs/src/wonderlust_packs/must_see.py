"""``rank-must-sees <city> <pack.json>``: flag the sights a first-time visitor expects.

OSM tags can't tell Prague Castle from a minor palace, but the rest of the world can: how many
Wikipedia language editions have an article on a place (Wikidata sitelinks) and how often
English Wikipedia readers open it (page views) say how famous it is. Every city's list is made
the same way from those signals, with no per-city tuning:

1. Candidates are pack places linked to a Wikidata item that is itself a place: it has
   coordinates, near the OSM place. That leaves out statues tagged with the person or god they
   show, zoo enclosures tagged with their animal, and churches tagged with their denomination.
   Chains are left out, and so are cafés, bars and shops tagged with the famous building they
   are in (their name isn't one of the item's names).
2. Each gets a fame score (``fame_score``); up to ``MUST_SEE_COUNT`` of the best are kept,
   one per Wikidata item, none that repeats a nearby pick's name ("Deutsches Museum" café),
   and none far less famous than the city's top sight (a small city gets a shorter list).
3. ``overrides.toml`` can add or remove places by OSM id, for the rare case the signals get
   wrong. It is meant to stay short.

With ``--tags`` the signals are fetched from Wikidata and Wikipedia (from the GitHub Action;
cloud dev sessions can't reach them) and saved to ``must-sees/<city>.json``, so the ranking can
be rerun and reviewed offline without them.
"""

import argparse
import json
import math
import re
import sys
import tomllib
from collections.abc import Iterable, Mapping
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from .cities import RAW_DIR, relation_id
from .describe import GetJson, get_json
from .geo import haversine_meters
from .opl import read_tags
from .pack import serialize

MUST_SEE_DIR = Path(__file__).resolve().parents[2] / "must-sees"
OVERRIDES = MUST_SEE_DIR / "overrides.toml"

WIKIDATA_API = "https://www.wikidata.org/w/api.php"
WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php"
WIKIDATA_BATCH = 50  # wbgetentities' limit per request
PAGEVIEW_BATCH = 50
VIEW_DAYS = 60  # the most prop=pageviews serves

MUST_SEE_COUNT = 20
# A small city's 20th best-known place is a minor church; stop below this share of the top score.
MIN_SHARE_OF_TOP = 0.45
# Only the best-linked items get the more expensive lookups (claims and page views).
CANDIDATES = 150
# A Wikidata item this far from the OSM place is about something else. Big parks are long:
# the Englischer Garten's coordinates are 1.7 km from the middle of its outline.
MAX_OFFSET_METERS = 1000.0
MAX_PARK_OFFSET_METERS = 3000.0
SPACIOUS = frozenset({"park", "zoo"})
# Places that are often tagged with the landmark they are in rather than their own item.
TENANTS = frozenset({"cafe", "restaurant", "bar", "nightclub", "bookshop", "vintage", "records"})
# Concert halls, theatres and restaurants are famous for what happens in the evening or at a
# meal, which the planner fits by interest; as daytime sights they rank a little lower.
VENUES = frozenset({"theatre", "cafe", "restaurant", "bar", "nightclub"})
VENUE_PENALTY = 1.0
# A pick whose name contains a nearby pick's name, or the other way round, is part of it or
# named after it: "Café Exponat Deutsches Museum", "Seehaus im Englischen Garten".
NAMESAKE_METERS = 1000.0

HUMAN = "Q5"
# Sitelinks to projects other than Wikipedias.
_NOT_WIKIPEDIA = frozenset(
    {"commonswiki", "specieswiki", "metawiki", "wikidatawiki", "mediawikiwiki", "sourceswiki"}
    | {"incubatorwiki", "outreachwiki", "foundationwiki", "wikimaniawiki", "wikifunctionswiki"}
)


@dataclass(frozen=True)
class Fame:
    """What the world knows about a place, from its Wikidata item."""

    qid: str
    sitelinks: int  # Wikipedia language editions with an article
    views: int | None  # English Wikipedia page views over VIEW_DAYS; None without an article
    person: bool  # the item is a human, so the OSM place only shows or honors them
    offset_meters: float | None  # from the item's own coordinates; None without any
    named: bool  # the place's name is one of the item's labels or aliases, or part of one


def fame_score(fame: Fame, category: str) -> float:
    """Language editions and daily English readers, both on a log scale.

    Sitelinks reward places known around the world (Prague's sights have many Czech-only
    articles but dozens of editions each); views reward what visitors actually read about.
    """
    daily_views = (fame.views or 0) / VIEW_DAYS
    score = math.log1p(fame.sitelinks) + math.log1p(daily_views)
    return score - VENUE_PENALTY if category in VENUES else score


# --- ranking ------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Overrides:
    add: frozenset[str] = frozenset()
    remove: frozenset[str] = frozenset()


def load_overrides(city: str, path: Path | None = None) -> Overrides:
    path = path or OVERRIDES
    if not path.exists():
        return Overrides()
    section = tomllib.loads(path.read_text(encoding="utf-8")).get(city, {})
    return Overrides(frozenset(section.get("add", [])), frozenset(section.get("remove", [])))


def _eligible(place: Mapping[str, Any], fame: Fame | None) -> bool:
    if fame is None or fame.person or fame.offset_meters is None:
        return False
    if place["category"] in TENANTS and not fame.named:
        return False
    spacious = place["category"] in SPACIOUS
    return fame.offset_meters <= (MAX_PARK_OFFSET_METERS if spacious else MAX_OFFSET_METERS)


def _names_overlap(a: str, b: str) -> bool:
    a, b = a.casefold(), b.casefold()
    return a in b or b in a


def rank_must_sees(
    places: list[Mapping[str, Any]],
    fame: Mapping[str, Fame],
    overrides: Overrides = Overrides(),
    count: int = MUST_SEE_COUNT,
) -> list[str]:
    """OSM ids of the city's must-sees, most famous first; overrides' additions come on top."""
    by_id = {place["osmId"]: place for place in places}

    def score_of(place: Mapping[str, Any]) -> float:
        return fame_score(fame[place["osmId"]], place["category"])

    ranked = sorted(
        (
            place
            for place in places
            if not place.get("chain")
            and place["osmId"] not in overrides.remove | overrides.add
            and _eligible(place, fame.get(place["osmId"]))
        ),
        # Ties (several OSM places on one item) go to the best-mapped place.
        key=lambda p: (-score_of(p), -p["signals"]["tagCount"], p["osmId"]),
    )
    floor = MIN_SHARE_OF_TOP * score_of(ranked[0]) if ranked else 0.0
    added = [by_id[i] for i in sorted(overrides.add) if i in by_id]
    picks: list[Mapping[str, Any]] = []
    seen_items: set[str] = set()
    for place in ranked:
        if len(picks) >= count or score_of(place) < floor:
            break
        qid = fame[place["osmId"]].qid
        if qid in seen_items:
            continue
        if any(
            _names_overlap(place["name"], pick["name"])
            and haversine_meters(place["lat"], place["lng"], pick["lat"], pick["lng"])
            <= NAMESAKE_METERS
            for pick in [*picks, *added]
        ):
            continue
        seen_items.add(qid)
        picks.append(place)
    return [p["osmId"] for p in [*picks, *added]]


def mark_must_sees(pack: dict[str, Any], osm_ids: Iterable[str]) -> None:
    """Set ``mustSee: true`` on exactly the given places."""
    wanted = set(osm_ids)
    for place in pack["places"]:
        place.pop("mustSee", None)
        if place["osmId"] in wanted:
            place["mustSee"] = True


# --- fetching -----------------------------------------------------------------------------------


def _wikipedia_count(sitelinks: Mapping[str, Any]) -> int:
    return sum(1 for site in sitelinks if site.endswith("wiki") and site not in _NOT_WIKIPEDIA)


def wikipedia_editions(qids: list[str], get: GetJson) -> dict[str, int]:
    """How many Wikipedia language editions have an article on each item."""
    linked = entities(qids, "sitelinks", get)
    return {qid: _wikipedia_count(e.get("sitelinks", {})) for qid, e in linked.items()}


def entities(qids: list[str], props: str, get: GetJson) -> dict[str, dict[str, Any]]:
    """Wikidata entities keyed by the id asked for (redirects followed)."""
    entities: dict[str, dict[str, Any]] = {}
    for start in range(0, len(qids), WIKIDATA_BATCH):
        batch = qids[start : start + WIKIDATA_BATCH]
        data = get(
            WIKIDATA_API, {"action": "wbgetentities", "ids": "|".join(batch), "props": props}
        )
        for key, entity in data.get("entities", {}).items():
            if "missing" not in entity:
                entities[entity.get("redirects", {}).get("from", key)] = entity
    return entities


def claim_values(entity: Mapping[str, Any], prop: str) -> list[Any]:
    values = []
    for claim in entity.get("claims", {}).get(prop, []):
        snak = claim.get("mainsnak", {})
        if snak.get("snaktype") == "value":
            values.append(snak["datavalue"]["value"])
    return values


def fetch_page_views(titles: Iterable[str], get: GetJson) -> dict[str, int]:
    """English Wikipedia page views over the last VIEW_DAYS days, by the title asked for."""
    wanted = sorted(set(titles))
    views: dict[str, int] = {}
    for start in range(0, len(wanted), PAGEVIEW_BATCH):
        batch = wanted[start : start + PAGEVIEW_BATCH]
        params = {
            "action": "query",
            "prop": "pageviews",
            "pvipdays": str(VIEW_DAYS),
            "redirects": "1",
            "titles": "|".join(batch),
        }
        totals: dict[str, int] = {}
        renamed: dict[str, str] = {}
        while True:
            data = get(WIKIPEDIA_API, params)
            query = data.get("query", {})
            renamed |= {r["from"]: r["to"] for r in query.get("normalized", [])}
            renamed |= {r["from"]: r["to"] for r in query.get("redirects", [])}
            for page in query.get("pages", []):
                daily = page.get("pageviews") or {}
                total = sum(v for v in daily.values() if v)
                totals[page["title"]] = totals.get(page["title"], 0) + total
            if "continue" not in data:
                break
            params = {**params, **data["continue"]}
        for title in batch:
            final = renamed.get(title, title)
            final = renamed.get(final, final)
            if final in totals:
                views[title] = totals[final]
    return views


def fetch_fame(
    places: list[Mapping[str, Any]],
    tags_by_id: Mapping[str, Mapping[str, str]],
    get: GetJson,
) -> dict[str, Fame]:
    """Fame signals for the best-linked places, by OSM id."""
    qid_of = {
        place["osmId"]: qid
        for place in places
        if not place.get("chain")
        and re.fullmatch(r"Q\d+", qid := tags_by_id.get(place["osmId"], {}).get("wikidata", ""))
    }
    linked = entities(sorted(set(qid_of.values())), "sitelinks", get)
    sitelinks = {q: _wikipedia_count(e.get("sitelinks", {})) for q, e in linked.items()}
    top = sorted(sitelinks, key=lambda q: (-sitelinks[q], q))[:CANDIDATES]
    claimed = entities(top, "claims|labels|aliases", get)
    enwiki = {
        q: title
        for q in top
        if (title := linked[q].get("sitelinks", {}).get("enwiki", {}).get("title"))
    }
    views = fetch_page_views(enwiki.values(), get)

    by_place = {p["osmId"]: p for p in places}
    fame: dict[str, Fame] = {}
    for osm_id, qid in qid_of.items():
        if qid not in claimed:
            continue
        entity = claimed[qid]
        kinds = {v.get("id") for v in claim_values(entity, "P31")}
        coords = claim_values(entity, "P625")
        place = by_place[osm_id]
        offset = (
            min(
                haversine_meters(place["lat"], place["lng"], c["latitude"], c["longitude"])
                for c in coords
            )
            if coords
            else None
        )
        names = [label["value"] for label in entity.get("labels", {}).values()]
        names += [
            alias["value"] for aliases in entity.get("aliases", {}).values() for alias in aliases
        ]
        fame[osm_id] = Fame(
            qid=qid,
            sitelinks=sitelinks[qid],
            views=views.get(enwiki[qid]) if qid in enwiki else None,
            person=HUMAN in kinds,
            offset_meters=round(offset) if offset is not None else None,
            named=any(place["name"].casefold() in name.casefold() for name in names),
        )
    return fame


def signals_path(city: str) -> Path:
    """Curated cities' signals are committed for review; on-demand cities' stay with the build."""
    if relation_id(city) is not None:
        return RAW_DIR / city / "fame.json"
    return MUST_SEE_DIR / f"{city}.json"


def save_fame(fame: Mapping[str, Fame], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = {osm_id: asdict(f) for osm_id, f in sorted(fame.items())}
    path.write_text(json.dumps(rows, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def load_fame(path: Path) -> dict[str, Fame]:
    rows = json.loads(path.read_text(encoding="utf-8"))
    return {osm_id: Fame(**row) for osm_id, row in rows.items()}


# --- CLI ----------------------------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="rank-must-sees", description=__doc__)
    parser.add_argument("city", help="city slug, e.g. prague")
    parser.add_argument("pack", type=Path, help="pack JSON to update in place")
    parser.add_argument(
        "--tags", type=Path, help="OPL with the pack places' tags; fetches fresh signals"
    )
    args = parser.parse_args(argv)
    pack = json.loads(args.pack.read_text(encoding="utf-8"))
    signals = signals_path(args.city)
    if args.tags:
        with args.tags.open(encoding="utf-8") as lines:
            tags_by_id = read_tags(lines)
        fame = fetch_fame(pack["places"], tags_by_id, get_json)
        save_fame(fame, signals)
    elif signals.exists():
        fame = load_fame(signals)
    else:
        parser.error(f"no saved signals at {signals}; pass --tags to fetch them")

    overrides = load_overrides(args.city)
    picks = rank_must_sees(pack["places"], fame, overrides)
    mark_must_sees(pack, picks)
    args.pack.write_bytes(serialize(pack))

    by_id = {p["osmId"]: p for p in pack["places"]}
    print(f"{len(picks)} must-sees for {pack['city']}:", file=sys.stderr)
    for rank, osm_id in enumerate(picks, 1):
        place, f = by_id[osm_id], fame.get(osm_id)
        detail = f"{f.sitelinks} wikis, {f.views or 0:,} views" if f else "override"
        print(f"  {rank:2}. {place['name']} ({osm_id}; {detail})", file=sys.stderr)
    if missing := sorted(overrides.add - by_id.keys()):
        print(f"Override ids not in the pack: {', '.join(missing)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
