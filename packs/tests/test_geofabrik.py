"""Picking the smallest Geofabrik region around a city (hand-written index, no network)."""

from wonderlust_packs.geofabrik import pick_region


def region(region_id: str, west: float, south: float, east: float, north: float) -> dict:
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    return {
        "type": "Feature",
        "properties": {"id": region_id, "name": region_id, "urls": {"pbf": f"{region_id}.pbf"}},
        "geometry": {"type": "MultiPolygon", "coordinates": [[ring]]},
    }


EUROPE = region("europe", -30, 30, 40, 72)
PORTUGAL = region("portugal", -10, 36, -6, 42)
SPAIN = region("spain", -10, 35, 5, 44)
LISBON_BOX = (-9.23, 38.69, -9.09, 38.8)


def test_picks_the_smallest_region_that_holds_the_whole_box() -> None:
    assert pick_region([EUROPE, SPAIN, PORTUGAL], LISBON_BOX) is PORTUGAL


def test_skips_regions_that_hold_only_part_of_the_box() -> None:
    edge = region("edge", -9.2, 38, -8, 39)  # misses Lisbon's western corners
    assert pick_region([EUROPE, edge], LISBON_BOX) is EUROPE


def test_holes_and_missing_downloads_dont_count() -> None:
    holed = region("holed", -11, 35, -5, 43)
    holed["geometry"]["coordinates"][0].append(
        [[-9.5, 38.5], [-9.0, 38.5], [-9.0, 39.0], [-9.5, 39.0], [-9.5, 38.5]]
    )
    no_pbf = region("no-pbf", -10, 36, -6, 42)
    no_pbf["properties"]["urls"] = {}
    assert pick_region([EUROPE, holed, no_pbf], LISBON_BOX) is EUROPE


def test_none_when_nothing_fits() -> None:
    assert pick_region([PORTUGAL], (100, 10, 101, 11)) is None
