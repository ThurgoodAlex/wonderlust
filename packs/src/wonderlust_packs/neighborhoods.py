"""Name the part of the city each place is in, from OSM's own ``place=*`` nodes."""

from collections.abc import Iterable
from dataclasses import dataclass

from .geo import GridIndex
from .places import Element

# Some cities tag few suburbs or quarters (Rome has 31 over 130 km2, so the Pantheon was "in" the
# Vatican); `neighbourhood` nodes name the parts a visitor walks between.
NEIGHBORHOOD_PLACE_TYPES = frozenset({"suburb", "quarter", "neighbourhood"})


@dataclass(frozen=True)
class Neighborhood:
    name: str
    lat: float
    lng: float


def extract_neighborhoods(elements: Iterable[Element]) -> list[Neighborhood]:
    """Named suburb, quarter and neighbourhood nodes, sorted by name then position."""
    found = {
        Neighborhood(name=tags["name"], lat=float(e["lat"]), lng=float(e["lon"]))
        for e in elements
        if e.get("type") == "node"
        and (tags := e.get("tags") or {}).get("place") in NEIGHBORHOOD_PLACE_TYPES
        and tags.get("name")
    }
    return sorted(found, key=lambda n: (n.name, n.lat, n.lng))


class NeighborhoodLocator:
    """Assigns a point to its nearest neighborhood centre."""

    def __init__(self, neighborhoods: list[Neighborhood]) -> None:
        if not neighborhoods:
            raise ValueError("no neighborhoods found; check the place=* part of the query")
        self._index = GridIndex([(n.lat, n.lng) for n in neighborhoods], cell_meters=500)

    def locate(self, lat: float, lng: float) -> int:
        return self._index.nearest(lat, lng, k=1)[0]
