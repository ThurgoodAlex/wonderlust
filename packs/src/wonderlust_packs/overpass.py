"""Fetch OSM data for a city from the Overpass API, caching raw responses on disk."""

import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from .cities import City

# Public Overpass instances, tried in turn when one is busy. All serve the same OSM data.
OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)
USER_AGENT = "wonderlust-packs (+https://github.com/ThurgoodAlex/wonderlust)"


def places_query(city: City) -> str:
    """Named candidate places plus suburb/quarter nodes for neighborhood names."""
    areas = "".join(f"area(id:{area_id});" for area_id in city.overpass_area_ids)
    area = f"({areas})->.city;"
    return f"""[out:json][timeout:300];
{area}
(
  nwr["name"]["tourism"~"^(museum|gallery|viewpoint|attraction|zoo)$"](area.city);
  nwr["name"]["historic"~"^(castle|monument|memorial|city_gate|ruins|archaeological_site)$"](area.city);
  nwr["name"]["amenity"~"^(cafe|restaurant|bar|pub|biergarten|nightclub|theatre|marketplace|place_of_worship)$"](area.city);
  nwr["name"]["leisure"~"^(park|garden)$"](area.city);
  nwr["name"]["shop"~"^(books|second_hand|antiques|music)$"](area.city);
  nwr["name"]["place"="square"]["wikidata"](area.city);
  node["name"]["place"~"^(suburb|quarter)$"](area.city);
);
out center tags qt;
"""


def fetch(query: str, cache_path: Path, *, refresh: bool = False, retries: int = 6) -> Any:
    """Return the parsed Overpass response, from ``cache_path`` unless ``refresh`` is set."""
    if cache_path.exists() and not refresh:
        return json.loads(cache_path.read_text(encoding="utf-8"))

    body = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(1, retries + 1):
        url = OVERPASS_URLS[(attempt - 1) % len(OVERPASS_URLS)]
        request = urllib.request.Request(url, data=body, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=900) as response:
                raw = response.read()
            data = json.loads(raw)
            break
        except urllib.error.HTTPError as error:
            detail = error.read()[:300].decode(errors="replace")
            print(f"  {url} failed: {error}: {detail}", file=sys.stderr, flush=True)
            last_error: Exception = error
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as error:
            print(f"  {url} failed: {error!r}", file=sys.stderr, flush=True)
            last_error = error
        if attempt == retries:
            raise RuntimeError(f"Overpass request failed after {retries} tries") from last_error
        # Overpass asks clients to back off when busy (HTTP 429/502/504).
        time.sleep(20 * attempt)

    if remark := data.get("remark"):
        # Overpass reports timeouts and memory limits here with a partial result.
        raise RuntimeError(f"Overpass returned an incomplete result: {remark}")
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_bytes(raw)
    return data
