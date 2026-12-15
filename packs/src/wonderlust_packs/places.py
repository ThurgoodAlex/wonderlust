"""Turn raw Overpass elements into candidate places: filter, deduplicate and enrich."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from .categories import classify
from .geo import GridIndex, haversine_meters
from .opening_hours import Interval, parse_opening_hours

# Two elements with the same name and category this close together are one place mapped twice
# (typically a point and a building outline).
DUPLICATE_RADIUS_METERS = 75.0

Element = Mapping[str, Any]


@dataclass(frozen=True)
class Place:
    osm_id: str
    name: str
    lat: float
    lng: float
    category: str
    tags: Mapping[str, str]

    @property
    def chain(self) -> bool:
        return "brand" in self.tags or "brand:wikidata" in self.tags

    @property
    def fee(self) -> bool | None:
        """Whether entry costs money, from OSM ``fee`` and ``charge``; None when unknown."""
        fee = self.tags.get("fee")
        charged = "charge" in self.tags
        if fee == "no":
            return None if charged else False
        if fee == "yes" or (fee is None and charged):
            return True
        return None

    @property
    def opening_hours(self) -> str | None:
        return self.tags.get("opening_hours")

    @property
    def hours(self) -> list[Interval] | None:
        raw = self.opening_hours
        return parse_opening_hours(raw) if raw else None

    def signals(self) -> dict[str, bool | int]:
        """Data-quality and prominence signals the scoring model reads."""
        return {
            "wikidata": "wikidata" in self.tags,
            "wikipedia": "wikipedia" in self.tags,
            "website": any(k in self.tags for k in ("website", "contact:website", "url")),
            "openingHours": "opening_hours" in self.tags,
            "heritage": "heritage" in self.tags,
            "touristAttraction": self.tags.get("tourism") == "attraction",
            "tagCount": len(self.tags),
        }


def element_position(element: Element) -> tuple[float, float] | None:
    if "lat" in element and "lon" in element:
        return float(element["lat"]), float(element["lon"])
    center = element.get("center")
    if center:
        return float(center["lat"]), float(center["lon"])
    return None


def extract_places(elements: Iterable[Element]) -> list[Place]:
    """Classify elements into places and drop duplicates. Output is sorted by OSM id."""
    places: list[Place] = []
    for element in elements:
        tags: dict[str, str] = dict(element.get("tags") or {})
        category = classify(tags)
        position = element_position(element)
        if category is None or position is None:
            continue
        places.append(
            Place(
                osm_id=f"{element['type']}/{element['id']}",
                name=tags["name"].strip(),
                lat=position[0],
                lng=position[1],
                category=category,
                tags=tags,
            )
        )
    return sorted(_deduplicate(places), key=lambda p: _osm_sort_key(p.osm_id))


def _deduplicate(places: list[Place]) -> list[Place]:
    # Richest-tagged first, so the copy we keep is the better mapped one.
    ranked = sorted(places, key=lambda p: (-len(p.tags), _osm_sort_key(p.osm_id)))
    index = GridIndex([(p.lat, p.lng) for p in ranked], cell_meters=DUPLICATE_RADIUS_METERS)
    dropped: set[int] = set()
    kept: list[Place] = []
    for i, place in enumerate(ranked):
        if i in dropped:
            continue
        kept.append(place)
        for j in index.nearest(place.lat, place.lng, k=16):
            other = ranked[j]
            if (
                j > i
                and other.category == place.category
                and other.name.casefold() == place.name.casefold()
                and haversine_meters(place.lat, place.lng, other.lat, other.lng)
                <= DUPLICATE_RADIUS_METERS
            ):
                dropped.add(j)
    return kept


def _osm_sort_key(osm_id: str) -> tuple[str, int]:
    kind, _, number = osm_id.partition("/")
    return kind, int(number)
