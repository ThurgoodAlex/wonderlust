"""Cities that have a pack, and where their OSM data comes from.

Curated cities are listed here. Any other city is named by its OSM boundary relation, e.g.
``r62428``, and described from OSM itself the first time it is built (``relation.py``, ADR-019).
"""

import os
import re
from dataclasses import dataclass
from pathlib import Path

# Where builds read and write (gitignored). A Lambda's only writable folder is /tmp, so it sets
# WONDERLUST_BUILD_DIR.
BUILD_DIR = Path(
    os.environ.get("WONDERLUST_BUILD_DIR") or Path(__file__).resolve().parents[2] / "build"
)
# Raw downloads and on-demand cities' descriptions and signals, per city.
RAW_DIR = BUILD_DIR / "raw"


@dataclass(frozen=True)
class City:
    slug: str
    name: str
    # OSM relations of the area the pack covers: usually the city boundary, or several borough
    # boundaries where the whole city is too big for one pack. Overpass area ids are relation
    # ids + 3_600_000_000.
    boundary_relation_ids: tuple[int, ...]
    # (west, south, east, north) around the boundary, for clipping an OSM extract with osmium.
    bbox: tuple[float, float, float, float]
    # ISO 3166-1 alpha-2, for the travel board's country count.
    country: str
    # Set when the boundary is too big to cover whole (a metro area like Tokyo): the pack covers
    # a circle around the city centre instead, as (lat, lng, meters).
    circle: tuple[float, float, int] | None = None

    @property
    def overpass_area_ids(self) -> tuple[int, ...]:
        return tuple(3_600_000_000 + relation for relation in self.boundary_relation_ids)

    def overpass_scope(self) -> tuple[str, str]:
        """An Overpass statement that sets up the city, and the filter that limits a query to it."""
        if self.circle:
            lat, lng, meters = self.circle
            return "", f"(around:{meters},{lat},{lng})"
        areas = "".join(f"area(id:{area_id});" for area_id in self.overpass_area_ids)
        return f"({areas})->.city;", "(area.city)"


CITIES: dict[str, City] = {
    "prague": City(
        slug="prague",
        name="Prague",
        boundary_relation_ids=(435514,),
        bbox=(14.22, 49.94, 14.71, 50.18),
        country="CZ",
    ),
    "vienna": City(
        slug="vienna",
        name="Vienna",
        boundary_relation_ids=(109166,),
        bbox=(16.18, 48.11, 16.58, 48.33),
        country="AT",
    ),
    "salzburg": City(
        slug="salzburg",
        name="Salzburg",
        boundary_relation_ids=(86538,),
        bbox=(12.98, 47.75, 13.12, 47.86),
        country="AT",
    ),
    "munich": City(
        slug="munich",
        name="Munich",
        boundary_relation_ids=(62428,),
        bbox=(11.36, 48.06, 11.73, 48.25),
        country="DE",
    ),
    # All five boroughs would be several times the pack size target, so New York starts with
    # the two a first visit mostly spends its days in.
    "new-york": City(
        slug="new-york",
        name="New York",
        boundary_relation_ids=(8398124, 369518),  # Manhattan, Brooklyn
        bbox=(-74.05, 40.56, -73.83, 40.89),
        country="US",
    ),
}


RELATION_SLUG = re.compile(r"r(\d+)")


def relation_id(slug: str) -> int | None:
    """The OSM relation an on-demand city's slug names, or None for a curated slug."""
    match = RELATION_SLUG.fullmatch(slug)
    return int(match.group(1)) if match else None


def get_city(slug: str) -> City:
    """A curated city, or an on-demand one described from OSM (cached after the first time)."""
    if slug in CITIES:
        return CITIES[slug]
    if relation_id(slug) is not None:
        # Imported here: describing a city needs Overpass, which curated builds never touch.
        from .relation import load_city

        return load_city(slug)
    known = ", ".join(sorted(CITIES))
    raise ValueError(f"unknown city {slug!r}; known cities: {known}, or r<OSM relation id>")
