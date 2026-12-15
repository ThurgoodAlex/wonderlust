"""Cities that have a pack, and where their OSM data comes from."""

from dataclasses import dataclass


@dataclass(frozen=True)
class City:
    slug: str
    name: str
    # OSM relation of the city boundary. Overpass area ids are relation ids + 3_600_000_000.
    boundary_relation_id: int
    # (west, south, east, north) around the boundary, for clipping an OSM extract with osmium.
    bbox: tuple[float, float, float, float]

    @property
    def overpass_area_id(self) -> int:
        return 3_600_000_000 + self.boundary_relation_id


CITIES: dict[str, City] = {
    "prague": City(
        slug="prague",
        name="Prague",
        boundary_relation_id=435514,
        bbox=(14.22, 49.94, 14.71, 50.18),
    ),
}


def get_city(slug: str) -> City:
    try:
        return CITIES[slug]
    except KeyError:
        known = ", ".join(sorted(CITIES))
        raise ValueError(f"unknown city {slug!r}; known cities: {known}") from None
