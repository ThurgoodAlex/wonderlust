from wonderlust_packs.walkgraph import MIN_COMPONENT_NODES, decode, encode, simplify
from wonderlust_packs.walking import WalkGraph


def line_graph(coords: list[tuple[float, float]]) -> WalkGraph:
    adjacency: list[list[tuple[int, float]]] = [[] for _ in coords]
    for i in range(len(coords) - 1):
        adjacency[i].append((i + 1, 1.0))
        adjacency[i + 1].append((i, 1.0))
    return WalkGraph(lats=[c[0] for c in coords], lngs=[c[1] for c in coords], adjacency=adjacency)


def star(center: tuple[float, float], arms: int, length: int, bend: bool = False) -> WalkGraph:
    """A junction with ``arms`` paths of ``length`` vertices each (island of arms + 1 junctions)."""
    lats, lngs = [center[0]], [center[1]]
    adjacency: list[list[tuple[int, float]]] = [[]]
    for arm in range(arms):
        previous = 0
        for step in range(1, length + 1):
            lats.append(center[0] + 0.0005 * step * (1 if arm % 2 else -1))
            lngs.append(
                center[1] + 0.0001 * (arm + 1) * step + (0.0004 if bend and step == 2 else 0)
            )
            adjacency.append([])
            vertex = len(lats) - 1
            adjacency[previous].append((vertex, 1.0))
            adjacency[vertex].append((previous, 1.0))
            previous = vertex
    return WalkGraph(lats=lats, lngs=lngs, adjacency=adjacency)


def test_chain_becomes_one_edge_with_its_shape() -> None:
    graph = star((50.0, 14.0), arms=MIN_COMPONENT_NODES, length=3, bend=True)
    simple = simplify(graph)
    # The junction plus one dead end per arm; every arm is a single edge.
    assert len(simple.nodes) == MIN_COMPONENT_NODES + 1
    assert len(simple.edges) == MIN_COMPONENT_NODES
    assert any(shape for _, _, shape in simple.edges)  # the bent arms keep a shape point


def test_straight_chain_loses_its_middle_vertices() -> None:
    graph = star((50.0, 14.0), arms=MIN_COMPONENT_NODES, length=4)
    assert all(shape == [] for _, _, shape in simplify(graph).edges)


def test_small_islands_are_dropped() -> None:
    graph = line_graph([(50.0, 14.0), (50.001, 14.0), (50.002, 14.0)])
    simple = simplify(graph)
    assert simple.nodes == [] and simple.edges == []


def test_encode_round_trips_to_a_metre() -> None:
    simple = simplify(star((50.0875, 14.4214), arms=MIN_COMPONENT_NODES, length=3, bend=True))
    back = decode(encode(simple))
    assert len(back.nodes) == len(simple.nodes)
    for (lat, lng), (lat2, lng2) in zip(simple.nodes, back.nodes, strict=True):
        assert abs(lat - lat2) < 1e-5 and abs(lng - lng2) < 1e-5
    assert [(a, b, len(s)) for a, b, s in back.edges] == [
        (a, b, len(s)) for a, b, s in simple.edges
    ]
