"""``add-descriptions <city> <pack> --tags <opl>``: say what each place in a pack is, with a photo.

Each place gets a short ``kind`` from its OSM tags ("Beer garden", "Catholic church"), and,
where OSM links it to one, an ``about`` text: the English Wikipedia summary, else an English
OSM ``description`` tag, else the Wikidata short description. Nothing is written by hand or
made up; a place with none of these gets no ``about`` and the app shows its kind and tags.

Tags come from the city's OSM extract (``osmium getid``, see the Build city pack workflow), so
this patches a committed pack without fetching places again. Wikipedia and Wikidata are
reached from the GitHub Action; cloud dev sessions can't reach them.
"""

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .opl import read_tags
from .overpass import USER_AGENT
from .pack import MAX_COMPRESSED_BYTES, compressed_size, serialize
from .photos import fetch_page_images, fetch_photos, file_title, osm_commons_file

WIKIDATA_API = "https://www.wikidata.org/w/api.php"
WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php"
WIKIDATA_BATCH = 50  # wbgetentities' limit per request
WIKIPEDIA_BATCH = 20  # prop=extracts' limit per request
MAX_ABOUT_CHARS = 300  # two or three lines on a stop card

# Countries whose plain OSM ``description`` tags are mostly in English. Elsewhere only
# ``description:en`` is read, so the app never shows Czech or German text to an English reader.
ENGLISH_COUNTRIES = frozenset({"US", "GB", "IE", "AU", "NZ"})

GetJson = Callable[[str, dict[str, str]], Any]


@dataclass(frozen=True)
class WikidataItem:
    description: str | None
    enwiki: str | None
    # The item's image (P18) as a Commons ``File:`` title.
    image: str | None = None


# --- kind ---------------------------------------------------------------------------------------

_SIMPLE_KINDS: tuple[tuple[str, str, str], ...] = (
    ("tourism", "gallery", "Art gallery"),
    ("tourism", "zoo", "Zoo"),
    ("tourism", "viewpoint", "Viewpoint"),
    ("historic", "city_gate", "City gate"),
    ("historic", "ruins", "Ruins"),
    ("historic", "archaeological_site", "Archaeological site"),
    ("historic", "monument", "Monument"),
    ("amenity", "theatre", "Theatre"),
    ("leisure", "park", "Park"),
    ("leisure", "garden", "Garden"),
    ("amenity", "marketplace", "Market"),
    ("amenity", "cafe", "Café"),
    ("amenity", "restaurant", "Restaurant"),
    ("amenity", "pub", "Pub"),
    ("amenity", "bar", "Bar"),
    ("amenity", "biergarten", "Beer garden"),
    ("amenity", "nightclub", "Club"),
    ("shop", "books", "Bookshop"),
    ("shop", "second_hand", "Second-hand shop"),
    ("shop", "antiques", "Antiques shop"),
    ("shop", "music", "Record shop"),
    ("place", "square", "Square"),
)
_MUSEUMS = {
    "art": "Art museum",
    "history": "History museum",
    "local": "Local museum",
    "military": "Military museum",
    "technology": "Technology museum",
    "science": "Science museum",
    "transport": "Transport museum",
    "railway": "Railway museum",
    "nature": "Natural history museum",
    "archaeological": "Archaeology museum",
    "open_air": "Open-air museum",
    "children": "Children's museum",
}
_CASTLES = {
    "palace": "Palace",
    "stately": "Stately home",
    "fortress": "Fortress",
    "castrum": "Fort",
    "manor": "Manor house",
}
_MEMORIALS = {
    "statue": "Statue",
    "bust": "Bust",
    "plaque": "Memorial plaque",
    "stolperstein": "Stolperstein",
    "war_memorial": "War memorial",
    "sculpture": "Sculpture",
    "obelisk": "Obelisk",
}
_WORSHIP_BUILDINGS = {
    "cathedral": "Cathedral",
    "basilica": "Basilica",
    "chapel": "Chapel",
    "church": "Church",
    "synagogue": "Synagogue",
    "mosque": "Mosque",
    "temple": "Temple",
    "monastery": "Monastery",
}
_RELIGIONS = {"jewish": "Synagogue", "muslim": "Mosque", "buddhist": "Temple", "hindu": "Temple"}
_DENOMINATIONS = {
    "catholic": "Catholic",
    "roman_catholic": "Catholic",
    "greek_catholic": "Greek Catholic",
    "orthodox": "Orthodox",
    "russian_orthodox": "Russian Orthodox",
    "protestant": "Protestant",
    "lutheran": "Lutheran",
    "evangelical": "Evangelical",
    "hussite": "Hussite",
    "anglican": "Anglican",
    "episcopal": "Episcopal",
    "baptist": "Baptist",
    "methodist": "Methodist",
    "presbyterian": "Presbyterian",
    "old_catholic": "Old Catholic",
}
_LANDMARKS = {"tower": "Tower", "bridge": "Bridge", "lighthouse": "Lighthouse"}


def kind_of(tags: Mapping[str, str]) -> str | None:
    """A short noun for what the place is, from its tags alone, e.g. "Catholic church"."""
    if tags.get("tourism") == "museum":
        return _MUSEUMS.get(tags.get("museum", ""), "Museum")
    if tags.get("historic") == "castle":
        return _CASTLES.get(tags.get("castle_type", ""), "Castle")
    for key, value, kind in _SIMPLE_KINDS:
        if tags.get(key) == value:
            return kind
    if tags.get("tourism") == "attraction":
        landmark = tags.get("man_made") or tags.get("building") or ""
        return _LANDMARKS.get(landmark, "Sight")
    if tags.get("historic") == "memorial":
        return _MEMORIALS.get(tags.get("memorial", ""), "Memorial")
    if tags.get("amenity") == "place_of_worship":
        building = _WORSHIP_BUILDINGS.get(tags.get("building", ""))
        noun = building or _RELIGIONS.get(tags.get("religion", ""), "Church")
        denomination = _DENOMINATIONS.get(tags.get("denomination", ""))
        if denomination and noun in {"Church", "Chapel", "Cathedral", "Basilica"}:
            return f"{denomination} {noun.lower()}"
        return noun
    return None


# --- text ---------------------------------------------------------------------------------------

# Parentheses holding pronunciations and other-language names: "(Czech: Pražský hrad; [...])".
_ASIDE = re.compile(r"\s*\((?:[^()]*[;:\[\u02c8][^()]*|[^()]*pronounced[^()]*|)\)")
# A sentence ends at ". " before a capital, unless the word before is a short abbreviation.
_SENTENCE_END = re.compile(r"(?<!\b[A-Z][a-z])(?<!\b[A-Z])[.!?](?=\s+[A-Z\"“])")


def clean_extract(text: str, max_chars: int = MAX_ABOUT_CHARS) -> str:
    """Tidy a Wikipedia summary and cut it to whole sentences that fit ``max_chars``."""
    text = _ASIDE.sub("", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s+([,.;])", r"\1", text)
    # Wikipedia's own sentence limit can stop after an abbreviation ("the Basilica of St.").
    if re.search(r"\b[A-Z][a-z]?\.$", text):
        ends = [m.end() for m in _SENTENCE_END.finditer(text)]
        if ends:
            text = text[: ends[-1]]
    if len(text) <= max_chars:
        return text
    ends = [m.end() for m in _SENTENCE_END.finditer(text) if m.end() <= max_chars]
    if ends:
        return text[: ends[-1]]
    cut = text[:max_chars].rsplit(" ", 1)[0].rstrip(",;: ")
    return f"{cut}…"


def _capitalize(text: str) -> str:
    return text[:1].upper() + text[1:]


def _enwiki_title(tags: Mapping[str, str], items: Mapping[str, WikidataItem]) -> str | None:
    item = items.get(tags.get("wikidata", ""))
    if item and item.enwiki:
        return item.enwiki
    language, _, title = tags.get("wikipedia", "").partition(":")
    if language == "en" and title:
        return title.split("#", 1)[0].strip()
    return None


def describe(
    tags: Mapping[str, str],
    items: Mapping[str, WikidataItem],
    extracts: Mapping[str, str],
    *,
    english: bool,
) -> dict[str, str] | None:
    """The best real description for a place: Wikipedia, else OSM, else Wikidata."""
    title = _enwiki_title(tags, items)
    if title and (extract := extracts.get(title)):
        return {"text": clean_extract(extract), "source": "wikipedia", "title": title}
    osm = tags.get("description:en") or (tags.get("description") if english else None)
    if osm and osm.strip():
        return {"text": clean_extract(_capitalize(osm.strip())), "source": "osm"}
    item = items.get(tags.get("wikidata", ""))
    # One- or two-word descriptions ("building", "park") say no more than the place's kind.
    if item and item.description and len(item.description.split()) >= 3:
        return {"text": _capitalize(item.description), "source": "wikidata"}
    return None


# --- fetching -----------------------------------------------------------------------------------


def fetch_wikidata(qids: Iterable[str], get_json: GetJson) -> dict[str, WikidataItem]:
    """English description and English Wikipedia title for each item, by the id asked for."""
    wanted = sorted(set(qids))
    items: dict[str, WikidataItem] = {}
    for start in range(0, len(wanted), WIKIDATA_BATCH):
        batch = wanted[start : start + WIKIDATA_BATCH]
        data = get_json(
            WIKIDATA_API,
            {
                "action": "wbgetentities",
                "ids": "|".join(batch),
                "props": "descriptions|sitelinks|claims",
                "languages": "en",
                "sitefilter": "enwiki",
            },
        )
        for key, entity in data.get("entities", {}).items():
            if "missing" in entity:
                continue
            description = entity.get("descriptions", {}).get("en", {}).get("value")
            enwiki = entity.get("sitelinks", {}).get("enwiki", {}).get("title")
            asked = entity.get("redirects", {}).get("from", key)
            items[asked] = WikidataItem(description, enwiki, _image(entity))
    return items


def _image(entity: Mapping[str, Any]) -> str | None:
    """The preferred, else first, non-deprecated P18 image."""
    claims = [c for c in entity.get("claims", {}).get("P18", []) if c.get("rank") != "deprecated"]
    claims.sort(key=lambda c: c.get("rank") != "preferred")
    for claim in claims:
        value = claim.get("mainsnak", {}).get("datavalue", {}).get("value")
        if isinstance(value, str) and value:
            return file_title(value)
    return None


def fetch_extracts(titles: Iterable[str], get_json: GetJson) -> dict[str, str]:
    """English Wikipedia intro text for each title, keyed by the title asked for."""
    wanted = sorted(set(titles))
    extracts: dict[str, str] = {}
    for start in range(0, len(wanted), WIKIPEDIA_BATCH):
        batch = wanted[start : start + WIKIPEDIA_BATCH]
        data = get_json(
            WIKIPEDIA_API,
            {
                "action": "query",
                "prop": "extracts",
                "exintro": "1",
                "explaintext": "1",
                "exsentences": "3",
                "exlimit": str(WIKIPEDIA_BATCH),
                "redirects": "1",
                "titles": "|".join(batch),
            },
        )
        query = data.get("query", {})
        renamed = {r["from"]: r["to"] for r in query.get("normalized", [])}
        moved = {r["from"]: r["to"] for r in query.get("redirects", [])}
        texts = {p["title"]: p.get("extract", "") for p in query.get("pages", [])}
        for title in batch:
            final = renamed.get(title, title)
            final = moved.get(final, final)
            if text := texts.get(final, "").strip():
                extracts[title] = text
    return extracts


def get_json(url: str, params: dict[str, str], retries: int = 5) -> Any:
    """GET a MediaWiki API, backing off when it's busy (HTTP 429 or 5xx)."""
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": "2"})
    request = urllib.request.Request(f"{url}?{query}", headers={"User-Agent": USER_AGENT})
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                data = json.loads(response.read())
            if "error" in data:
                raise RuntimeError(f"{url}: {data['error']}")
            return data
        except urllib.error.HTTPError as error:
            if error.code != 429 and error.code < 500:
                raise
            print(f"  {url}: {error}", file=sys.stderr, flush=True)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            print(f"  {url}: {error!r}", file=sys.stderr, flush=True)
        if attempt == retries:
            raise RuntimeError(f"{url} failed after {retries} tries")
        time.sleep(5 * attempt)
    raise AssertionError("unreachable")


# --- pack ---------------------------------------------------------------------------------------


def add_descriptions(
    pack: dict[str, Any],
    tags_by_id: Mapping[str, Mapping[str, str]],
    get_json: GetJson,
) -> Counter[str]:
    """Set ``kind``, ``about`` and ``photo`` on the pack's places. Returns counts by source."""
    tagged = [tags_by_id.get(place["osmId"]) for place in pack["places"]]
    qids = [t["wikidata"] for t in tagged if t and re.fullmatch(r"Q\d+", t.get("wikidata", ""))]
    items = fetch_wikidata(qids, get_json)
    titles = {title for t in tagged if t and (title := _enwiki_title(t, items))}
    extracts = fetch_extracts(titles, get_json)
    files = [_photo_file(t, items) for t in tagged]
    page_images = fetch_page_images(
        {
            title
            for t, f in zip(tagged, files, strict=True)
            if t and not f and (title := _enwiki_title(t, items))
        },
        get_json,
    )
    files = [
        f or (page_images.get(_enwiki_title(t, items) or "") if t else None)
        for t, f in zip(tagged, files, strict=True)
    ]
    photos = fetch_photos({f for f in files if f}, get_json)

    stats: Counter[str] = Counter()
    english = pack.get("country") in ENGLISH_COUNTRIES
    add_kinds(pack, tags_by_id)
    for place, tags, file in zip(pack["places"], tagged, files, strict=True):
        place.pop("about", None)
        place.pop("photo", None)
        if tags is None:
            # OSM changed between the pack build and the extract; the app falls back to category.
            stats["no tags"] += 1
            continue
        about = describe(tags, items, extracts, english=english)
        if about:
            place["about"] = about
        stats[about["source"] if about else "none"] += 1
        if file and (photo := photos.get(file)):
            place["photo"] = photo
            stats["photo"] += 1
    return stats


def add_kinds(pack: dict[str, Any], tags_by_id: Mapping[str, Mapping[str, str]]) -> None:
    """Set ``kind`` on the pack's places from their tags alone (no network)."""
    for place in pack["places"]:
        place.pop("kind", None)
        tags = tags_by_id.get(place["osmId"])
        if tags and (kind := kind_of(tags)):
            place["kind"] = kind


def _photo_file(tags: Mapping[str, str] | None, items: Mapping[str, WikidataItem]) -> str | None:
    if tags is None:
        return None
    item = items.get(tags.get("wikidata", ""))
    return (item.image if item else None) or osm_commons_file(tags)


def print_ids(pack: Mapping[str, Any]) -> None:
    """The pack's OSM ids in ``osmium getid`` form (``n123``), one per line."""
    for place in pack["places"]:
        kind, _, number = place["osmId"].partition("/")
        print(f"{kind[0]}{number}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="add-descriptions", description=__doc__)
    parser.add_argument("city", help="city slug, e.g. prague")
    parser.add_argument("pack", type=Path, help="pack JSON to update in place")
    parser.add_argument("--tags", type=Path, help="OPL with the tags of the pack's places")
    parser.add_argument("--print-ids", action="store_true", help="print ids for osmium getid")
    args = parser.parse_args(argv)
    pack = json.loads(args.pack.read_text(encoding="utf-8"))
    if args.print_ids:
        print_ids(pack)
        return 0
    if not args.tags:
        parser.error("--tags is required")
    with args.tags.open(encoding="utf-8") as lines:
        tags_by_id = read_tags(lines)
    stats = add_descriptions(pack, tags_by_id, get_json)
    data = serialize(pack)
    size = compressed_size(data)
    counts = ", ".join(f"{source} {n}" for source, n in stats.most_common())
    print(f"Descriptions for {len(pack['places'])} places: {counts}", file=sys.stderr)
    print(f"Size: {len(data):,} bytes raw, {size:,} bytes gzipped", file=sys.stderr)
    if size > MAX_COMPRESSED_BYTES:
        print(
            f"Over the {MAX_COMPRESSED_BYTES:,} byte target; pack left as it was.", file=sys.stderr
        )
        return 1
    args.pack.write_bytes(data)
    return 0


if __name__ == "__main__":
    sys.exit(main())
