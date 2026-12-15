"""Fetch OSM data for a city from the Overpass API, caching raw responses on disk."""

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from .cities import City
from .walking import WALKABLE_HIGHWAYS

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
USER_AGENT = "wonderlust-packs (+https://github.com/ThurgoodAlex/wonderlust)"


def places_query(city: City) -> str:
    """Named candidate places plus suburb/quarter nodes for neighborhood names."""
    area = f"area(id:{city.overpass_area_id})->.city;"
    return f"""[out:json][timeout:300];
{area}
(
  nwr["name"]["tourism"~"^(museum|gallery|viewpoint|attraction|zoo)$"](area.city);
  nwr["name"]["historic"~"^(castle|monument|memorial|city_gate|ruins|archaeological_site)$"](area.city);
  nwr["name"]["amenity"~"^(cafe|restaurant|bar|pub|biergarten|nightclub|theatre|marketplace|place_of_worship)$"](area.city);
  nwr["name"]["leisure"~"^(park|garden)$"](area.city);
  nwr["name"]["shop"~"^(books|second_hand|antiques|music)$"](area.city);
  node["name"]["place"~"^(suburb|quarter)$"](area.city);
);
out center tags qt;
"""


def walking_query(city: City) -> str:
    """Walkable ways (with node refs) and the coordinates of their nodes."""
    highways = "|".join(sorted(WALKABLE_HIGHWAYS))
    return f"""[out:json][timeout:600][maxsize:2147483648];
area(id:{city.overpass_area_id})->.city;
(
  way["highway"~"^({highways})$"](area.city);
  way["highway"]["foot"~"^(yes|designated|permissive)$"](area.city);
)->.ways;
.ways out body qt;
.ways > ->.nodes;
.nodes out skel qt;
"""


def fetch(query: str, cache_path: Path, *, refresh: bool = False, retries: int = 3) -> Any:
    """Return the parsed Overpass response, from ``cache_path`` unless ``refresh`` is set."""
    if cache_path.exists() and not refresh:
        return json.loads(cache_path.read_text(encoding="utf-8"))

    body = urllib.parse.urlencode({"data": query}).encode()
    request = urllib.request.Request(OVERPASS_URL, data=body, headers={"User-Agent": USER_AGENT})
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(request, timeout=900) as response:
                raw = response.read()
            break
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            if attempt == retries:
                raise RuntimeError(f"Overpass request failed after {retries} tries") from error
            # Overpass asks clients to back off when busy (HTTP 429/504).
            time.sleep(30 * attempt)

    data = json.loads(raw)
    if remark := data.get("remark"):
        # Overpass reports timeouts and memory limits here with a partial result.
        raise RuntimeError(f"Overpass returned an incomplete result: {remark}")
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_bytes(raw)
    return data
