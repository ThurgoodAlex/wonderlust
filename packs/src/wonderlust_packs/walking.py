"""Walking distances between nearby places, routed over the OSM footpath network.

For each place we route to its ``k`` nearest places (by straight line) and keep the walking
distance in meters. Longer legs are left to the engine, which falls back to straight-line
distance times ``DETOUR_FACTOR``. Elevation and stairs are not modelled yet.
"""

import heapq
import itertools
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

from .geo import GridIndex, haversine_meters
from .places import Element

DEFAULT_NEIGHBORS = 30
DETOUR_FACTOR = 1.3
METERS_PER_MINUTE = 75  # 4.5 km/h
# A place further than this from any footpath is not routed (it is probably mis-mapped).
MAX_SNAP_METERS = 250.0
# Stop searching once routes get this long; such legs use the straight-line fallback.
MAX_ROUTE_METERS = 6_000.0

WALKABLE_HIGHWAYS = frozenset(
    {
        "footway",
        "path",
        "pedestrian",
        "steps",
        "living_street",
        "residential",
        "service",
        "unclassified",
        "road",
        "track",
        "cycleway",
        "bridleway",
        "corridor",
        "tertiary",
        "tertiary_link",
        "secondary",
        "secondary_link",
        "primary",
        "primary_link",
    }
)
_FOOT_ALLOWED = frozenset({"yes", "designated", "permissive"})
_NO_ACCESS = frozenset({"no", "private"})


def is_walkable(tags: Mapping[str, str]) -> bool:
    foot = tags.get("foot")
    if foot in _FOOT_ALLOWED:
        return "highway" in tags
    if foot in _NO_ACCESS or tags.get("access") in _NO_ACCESS:
        return False
    return tags.get("highway") in WALKABLE_HIGHWAYS


@dataclass
class WalkGraph:
    lats: list[float]
    lngs: list[float]
    adjacency: list[list[tuple[int, float]]]

    @classmethod
    def from_elements(cls, elements: Iterable[Element]) -> "WalkGraph":
        """Build from an Overpass response holding ways (with node refs) and their nodes."""
        coords: dict[int, tuple[float, float]] = {}
        ways: list[Sequence[int]] = []
        for element in elements:
            if element.get("type") == "node":
                coords[int(element["id"])] = (float(element["lat"]), float(element["lon"]))
            elif element.get("type") == "way" and is_walkable(element.get("tags") or {}):
                ways.append(element["nodes"])

        index_of: dict[int, int] = {}
        lats: list[float] = []
        lngs: list[float] = []
        adjacency: list[list[tuple[int, float]]] = []

        def vertex(osm_node: int) -> int:
            if osm_node not in index_of:
                index_of[osm_node] = len(lats)
                lat, lng = coords[osm_node]
                lats.append(lat)
                lngs.append(lng)
                adjacency.append([])
            return index_of[osm_node]

        for nodes in ways:
            present = [n for n in nodes if n in coords]
            for a, b in itertools.pairwise(present):
                if a == b:
                    continue
                u, v = vertex(a), vertex(b)
                meters = haversine_meters(lats[u], lngs[u], lats[v], lngs[v])
                adjacency[u].append((v, meters))
                adjacency[v].append((u, meters))
        return cls(lats=lats, lngs=lngs, adjacency=adjacency)

    def __len__(self) -> int:
        return len(self.lats)


def shortest_distances(
    graph: WalkGraph, source: int, targets: set[int], max_meters: float
) -> dict[int, float]:
    """Dijkstra from ``source`` until every target is settled or ``max_meters`` is passed."""
    remaining = set(targets)
    found: dict[int, float] = {}
    best: dict[int, float] = {source: 0.0}
    queue: list[tuple[float, int]] = [(0.0, source)]
    while queue and remaining:
        dist, vertex = heapq.heappop(queue)
        if dist > best.get(vertex, float("inf")):
            continue
        if dist > max_meters:
            break
        if vertex in remaining:
            remaining.discard(vertex)
            found[vertex] = dist
        for neighbor, meters in graph.adjacency[vertex]:
            candidate = dist + meters
            if candidate < best.get(neighbor, float("inf")):
                best[neighbor] = candidate
                heapq.heappush(queue, (candidate, neighbor))
    return found


def walking_neighbors(
    points: Sequence[tuple[float, float]],
    graph: WalkGraph,
    k: int = DEFAULT_NEIGHBORS,
) -> list[list[tuple[int, int]]]:
    """For each point, ``(other point index, walking meters)`` to its ``k`` nearest points.

    Pairs with no route (unsnappable point, disconnected network, or a route longer than
    ``MAX_ROUTE_METERS``) are left out. Sorted by walking distance, then index.
    """
    snaps = _snap(points, graph)
    point_index = GridIndex(list(points), cell_meters=200)

    # Group sources by graph vertex so each vertex runs one search for all its places.
    wanted: dict[int, list[tuple[int, list[int]]]] = {}
    for i, (lat, lng) in enumerate(points):
        if snaps[i] is None:
            continue
        others = [j for j in point_index.nearest(lat, lng, k=k + 1) if j != i][:k]
        source_vertex, _ = snaps[i]
        wanted.setdefault(source_vertex, []).append((i, others))

    result: list[list[tuple[int, int]]] = [[] for _ in points]
    for source_vertex, requests in wanted.items():
        target_vertices = {
            snap[0] for _, others in requests for j in others if (snap := snaps[j]) is not None
        }
        distances = shortest_distances(graph, source_vertex, target_vertices, MAX_ROUTE_METERS)
        for i, others in requests:
            source_snap = snaps[i]
            assert source_snap is not None
            legs: list[tuple[int, int]] = []
            for j in others:
                target_snap = snaps[j]
                if target_snap is None or target_snap[0] not in distances:
                    continue
                routed = source_snap[1] + distances[target_snap[0]] + target_snap[1]
                # Snapping both ends to the same vertex can undercut the straight line.
                straight = haversine_meters(*points[i], *points[j])
                legs.append((j, round(max(routed, straight))))
            result[i] = sorted(legs, key=lambda leg: (leg[1], leg[0]))
    return result


def _snap(
    points: Sequence[tuple[float, float]], graph: WalkGraph
) -> list[tuple[int, float] | None]:
    """Nearest graph vertex and the distance to it, for each point."""
    if len(graph) == 0:
        return [None for _ in points]
    vertex_index = GridIndex(list(zip(graph.lats, graph.lngs, strict=True)), cell_meters=100)
    snaps: list[tuple[int, float] | None] = []
    for lat, lng in points:
        nearest = vertex_index.nearest(lat, lng, k=1, max_rings=3)
        if not nearest:
            snaps.append(None)
            continue
        vertex = nearest[0]
        meters = haversine_meters(lat, lng, graph.lats[vertex], graph.lngs[vertex])
        snaps.append((vertex, meters) if meters <= MAX_SNAP_METERS else None)
    return snaps
