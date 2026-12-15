import pytest

from wonderlust_packs.geo import haversine_meters
from wonderlust_packs.walking import WalkGraph, is_walkable, walking_neighbors


def nodes(*coords: tuple[int, float, float]) -> list[dict]:
    return [{"type": "node", "id": i, "lat": lat, "lon": lng} for i, lat, lng in coords]


def way(osm_id: int, refs: list[int], **tags: str) -> dict:
    return {"type": "way", "id": osm_id, "nodes": refs, "tags": {"highway": "footway", **tags}}


# Two riverbanks 111 m apart, joined only by a bridge about 500 m east.
NORTH_WEST, NORTH_EAST, SOUTH_WEST, SOUTH_EAST = 1, 2, 3, 4
RIVER = [
    *nodes(
        (NORTH_WEST, 50.001, 14.0),
        (NORTH_EAST, 50.001, 14.007),
        (SOUTH_WEST, 50.000, 14.0),
        (SOUTH_EAST, 50.000, 14.007),
    ),
    way(10, [NORTH_WEST, NORTH_EAST]),
    way(11, [SOUTH_WEST, SOUTH_EAST]),
    way(12, [NORTH_EAST, SOUTH_EAST], bridge="yes"),
]


def test_route_goes_round_by_the_bridge() -> None:
    graph = WalkGraph.from_elements(RIVER)
    points = [(50.001, 14.0), (50.000, 14.0)]
    [[(other, meters)], [(back, meters_back)]] = walking_neighbors(points, graph, k=1)
    straight = haversine_meters(*points[0], *points[1])
    bridge_route = 2 * haversine_meters(50.0, 14.0, 50.0, 14.007) + straight
    assert other == 1 and back == 0
    assert meters == meters_back == pytest.approx(bridge_route, abs=2)
    assert meters > 9 * straight


def test_unwalkable_ways_are_left_out_of_the_graph() -> None:
    elements = [
        *nodes((1, 50.0, 14.0), (2, 50.0, 14.001)),
        {"type": "way", "id": 1, "nodes": [1, 2], "tags": {"highway": "motorway"}},
    ]
    assert len(WalkGraph.from_elements(elements)) == 0


@pytest.mark.parametrize(
    ("tags", "walkable"),
    [
        ({"highway": "footway"}, True),
        ({"highway": "residential"}, True),
        ({"highway": "motorway"}, False),
        ({"highway": "trunk", "foot": "yes"}, True),
        ({"highway": "service", "access": "private"}, False),
        ({"highway": "footway", "foot": "no"}, False),
    ],
)
def test_is_walkable(tags: dict[str, str], walkable: bool) -> None:
    assert is_walkable(tags) is walkable


def test_places_far_from_any_path_get_no_routes() -> None:
    graph = WalkGraph.from_elements(RIVER)
    points = [(50.001, 14.0), (50.05, 14.0)]  # second point is 5 km away from every path
    assert walking_neighbors(points, graph, k=1) == [[], []]


def test_neighbors_are_the_k_nearest_sorted_by_walking_distance() -> None:
    line = [(i, 50.0, 14.0 + i * 0.001) for i in range(1, 7)]
    elements = [*nodes(*line), way(1, [i for i, _, _ in line])]
    points = [(lat, lng) for _, lat, lng in line]
    result = walking_neighbors(points, WalkGraph.from_elements(elements), k=2)
    assert [other for other, _ in result[0]] == [1, 2]
    assert [other for other, _ in result[3]] == [2, 4]
    assert all(meters > 0 for legs in result for _, meters in legs)
