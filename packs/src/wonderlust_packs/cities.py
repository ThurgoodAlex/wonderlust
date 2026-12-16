"""Cities that have a pack, and where their OSM data comes from."""

from dataclasses import dataclass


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

    @property
    def overpass_area_ids(self) -> tuple[int, ...]:
        return tuple(3_600_000_000 + relation for relation in self.boundary_relation_ids)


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


def get_city(slug: str) -> City:
    try:
        return CITIES[slug]
    except KeyError:
        known = ", ".join(sorted(CITIES))
        raise ValueError(f"unknown city {slug!r}; known cities: {known}") from None
