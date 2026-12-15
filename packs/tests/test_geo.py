import random

from wonderlust_packs.geo import GridIndex, haversine_meters


def test_haversine_one_degree_of_latitude() -> None:
    assert abs(haversine_meters(50.0, 14.0, 51.0, 14.0) - 111_195) < 10


def test_grid_nearest_matches_brute_force() -> None:
    rng = random.Random(7)
    points = [
        (50.0 + rng.uniform(-0.05, 0.05), 14.4 + rng.uniform(-0.08, 0.08)) for _ in range(400)
    ]
    index = GridIndex(points, cell_meters=150)
    for lat, lng in points[:40]:
        expected = sorted(
            range(len(points)), key=lambda i: (haversine_meters(lat, lng, *points[i]), i)
        )[:10]
        assert index.nearest(lat, lng, k=10) == expected


def test_grid_nearest_on_empty_index() -> None:
    assert GridIndex([], cell_meters=100).nearest(50.0, 14.0, k=3) == []
