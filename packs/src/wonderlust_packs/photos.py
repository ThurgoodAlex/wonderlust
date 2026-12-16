"""A Wikimedia Commons photo for places that OSM links to one, with its credit and license.

The file comes from the place's Wikidata image (P18), else its OSM ``wikimedia_commons`` tag,
else the free lead image of its English Wikipedia article. Commons files are freely licensed
but most need attribution, so a photo without an author or license name is left out.
"""

import html
import re
from collections.abc import Callable, Iterable, Mapping
from typing import Any

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php"
BATCH = 50  # titles per request for imageinfo and pageimages
THUMB_WIDTH = 640  # a stop card is ~340 CSS px wide; 2x for sharp phone screens
MAX_CREDIT_CHARS = 80
# Drawings, maps and logos rather than photos of the place.
SKIPPED_MIME = frozenset({"image/svg+xml"})

GetJson = Callable[[str, dict[str, str]], Any]


def file_title(name: str) -> str:
    """``File:Name.jpg`` with spaces, from a P18 value, OSM tag or page image name."""
    name = name.strip().removeprefix("File:").removeprefix("file:").replace("_", " ")
    return f"File:{name}"


def osm_commons_file(tags: Mapping[str, str]) -> str | None:
    value = tags.get("wikimedia_commons", "")
    return file_title(value) if value.lower().startswith("file:") else None


def plain_text(value: str) -> str:
    """Commons metadata is HTML: keep its text, on one line."""
    text = html.unescape(re.sub(r"<[^>]+>", " ", value))
    return re.sub(r"\s+", " ", text).strip()


def fetch_page_images(titles: Iterable[str], get_json: GetJson) -> dict[str, str]:
    """The free lead image of each English Wikipedia article, keyed by the title asked for."""
    wanted = sorted(set(titles))
    images: dict[str, str] = {}
    for start in range(0, len(wanted), BATCH):
        batch = wanted[start : start + BATCH]
        data = get_json(
            WIKIPEDIA_API,
            {
                "action": "query",
                "prop": "pageimages",
                "piprop": "name",
                "pilicense": "free",
                "pilimit": str(BATCH),
                "redirects": "1",
                "titles": "|".join(batch),
            },
        )
        query = data.get("query", {})
        renamed = {r["from"]: r["to"] for r in query.get("normalized", [])}
        moved = {r["from"]: r["to"] for r in query.get("redirects", [])}
        names = {p["title"]: p.get("pageimage") for p in query.get("pages", [])}
        for title in batch:
            final = renamed.get(title, title)
            final = moved.get(final, final)
            if name := names.get(final):
                images[title] = file_title(name)
    return images


def fetch_photos(files: Iterable[str], get_json: GetJson) -> dict[str, dict[str, str]]:
    """Thumbnail URL, author and license of each Commons file, keyed by ``File:`` title."""
    wanted = sorted(set(files))
    photos: dict[str, dict[str, str]] = {}
    for start in range(0, len(wanted), BATCH):
        batch = wanted[start : start + BATCH]
        data = get_json(
            COMMONS_API,
            {
                "action": "query",
                "prop": "imageinfo",
                "iiprop": "url|mime|extmetadata",
                "iiextmetadatafilter": "Artist|LicenseShortName",
                "iiurlwidth": str(THUMB_WIDTH),
                "titles": "|".join(batch),
            },
        )
        query = data.get("query", {})
        renamed = {r["from"]: r["to"] for r in query.get("normalized", [])}
        pages = {p["title"]: p for p in query.get("pages", [])}
        for title in batch:
            page = pages.get(renamed.get(title, title), {})
            if photo := _photo(page):
                photos[title] = photo
    return photos


def _photo(page: Mapping[str, Any]) -> dict[str, str] | None:
    info = (page.get("imageinfo") or [{}])[0]
    meta = info.get("extmetadata", {})
    url = info.get("thumburl")
    credit = plain_text(meta.get("Artist", {}).get("value", ""))
    license_name = plain_text(meta.get("LicenseShortName", {}).get("value", ""))
    if not url or not credit or not license_name or info.get("mime") in SKIPPED_MIME:
        return None
    if len(credit) > MAX_CREDIT_CHARS:
        credit = credit[: MAX_CREDIT_CHARS - 1].rstrip() + "…"
    return {
        # Commons adds tracking parameters; the bare thumbnail URL serves the same image.
        "url": url.split("?", 1)[0],
        "file": page["title"].removeprefix("File:"),
        "credit": credit,
        "license": license_name,
    }
