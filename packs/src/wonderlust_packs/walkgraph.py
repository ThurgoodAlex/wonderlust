"""The footpath network, shrunk to a file the app can route over (ADR-021).

``walking.py`` routes over every OSM node. The app only needs junctions and dead ends, plus the
shape of the path between them to draw it. So chains of degree-2 vertices become one edge with a
simplified shape, and tiny disconnected islands are dropped.

File format (``<city>.v1.walk.json``), integers are degrees x ``scale``:

    {"v": 1, "scale": 100000,
     "nodes": [lat0, lng0, dLat1, dLng1, ...],      # first node absolute, the rest deltas
     "edges": [from, to, k, dLat1, dLng1, ..., dLatK, dLngK, ...]}   # k shape points between

An edge's shape points are deltas from the previous point, starting at its ``from`` node; the
edge ends at its ``to`` node. Edges are undirected.
"""

import argparse
import gzip
import itertools
import json
import math
import sys
from dataclasses import dataclass, field
from pathlib import Path

from . import pack_id
from .cities import BUILD_DIR, get_city
from .geo import haversine_meters
from .opl import read_opl
from .walking import WalkGraph

SCALE = 100_000
# A shape point closer than this to the straight line between its neighbors is dropped.
SHAPE_TOLERANCE_METERS = 3.0
# Disconnected islands with fewer junctions than this are not worth shipping.
MIN_COMPONENT_NODES = 30
# The build fails above this: the file is fetched with the map (ADR-021).
MAX_COMPRESSED_BYTES = 12_000_000


@dataclass
class SimpleGraph:
    nodes: list[tuple[float, float]] = field(default_factory=list)
    # (from, to, shape points strictly between them)
    edges: list[tuple[int, int, list[tuple[float, float]]]] = field(default_factory=list)


def simplify(graph: WalkGraph, tolerance: float = SHAPE_TOLERANCE_METERS) -> SimpleGraph:
    """Keep junctions and dead ends; fold the vertices between them into edge shapes."""
    neighbors = [
        sorted({n for n, _ in adjacent if n != v}) for v, adjacent in enumerate(graph.adjacency)
    ]
    keep = [len(n) != 2 and len(n) > 0 for n in neighbors]

    raw_edges: list[tuple[int, int, list[int]]] = []
    seen: set[tuple[int, int]] = set()
    for start in range(len(neighbors)):
        if not keep[start]:
            continue
        for first in neighbors[start]:
            if (start, first) in seen:
                continue
            path = [first]
            previous, current = start, first
            while not keep[current]:
                step = [n for n in neighbors[current] if n != previous]
                if not step:  # a ring closing on itself
                    break
                previous, current = current, step[0]
                path.append(current)
            if not keep[current]:
                continue
            seen.add((start, first))
            seen.add((current, previous))
            raw_edges.append((start, current, path[:-1]))

    # Connected components over kept vertices, to drop tiny islands.
    parent = list(range(len(neighbors)))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for u, v, _ in raw_edges:
        parent[find(u)] = find(v)
    size: dict[int, int] = {}
    for v in range(len(neighbors)):
        if keep[v]:
            size[find(v)] = size.get(find(v), 0) + 1

    used = sorted(
        {v for u, w, _ in raw_edges for v in (u, w) if size[find(v)] >= MIN_COMPONENT_NODES},
        # Neighboring junctions end up next to each other, so deltas stay small.
        key=lambda v: (round(graph.lats[v] * 500), graph.lngs[v]),
    )
    index = {v: i for i, v in enumerate(used)}
    result = SimpleGraph(nodes=[(graph.lats[v], graph.lngs[v]) for v in used])
    best: dict[tuple[int, int], tuple[float, list[tuple[float, float]]]] = {}
    for u, v, middle in raw_edges:
        if u not in index or v not in index:
            continue
        a, b = index[u], index[v]
        points = [(graph.lats[m], graph.lngs[m]) for m in middle]
        shape = _douglas_peucker([result.nodes[a], *points, result.nodes[b]], tolerance)[1:-1]
        if a == b and not shape:
            continue
        length = _length([result.nodes[a], *shape, result.nodes[b]])
        key = (min(a, b), max(a, b))
        if a > b:
            shape = shape[::-1]
        # Parallel ways between the same junctions: keep the shortest.
        if key not in best or length < best[key][0]:
            best[key] = (length, shape)
    result.edges = [(a, b, shape) for (a, b), (_, shape) in sorted(best.items())]
    return result


def encode(graph: SimpleGraph) -> dict[str, object]:
    nodes: list[int] = []
    previous = (0, 0)
    for lat, lng in graph.nodes:
        point = (round(lat * SCALE), round(lng * SCALE))
        nodes += [point[0] - previous[0], point[1] - previous[1]]
        previous = point
    edges: list[int] = []
    for a, b, shape in graph.edges:
        edges += [a, b, len(shape)]
        last = (round(graph.nodes[a][0] * SCALE), round(graph.nodes[a][1] * SCALE))
        for lat, lng in shape:
            point = (round(lat * SCALE), round(lng * SCALE))
            edges += [point[0] - last[0], point[1] - last[1]]
            last = point
    return {"v": 1, "scale": SCALE, "nodes": nodes, "edges": edges}


def serialize(graph: SimpleGraph) -> bytes:
    return json.dumps(encode(graph), separators=(",", ":")).encode()


def decode(data: dict[str, object]) -> SimpleGraph:
    """The inverse of ``encode`` (used by tests; the app has its own reader)."""
    scale = int(data["scale"])  # type: ignore[call-overload]
    flat_nodes: list[int] = data["nodes"]  # type: ignore[assignment]
    nodes: list[tuple[float, float]] = []
    lat = lng = 0
    for i in range(0, len(flat_nodes), 2):
        lat += flat_nodes[i]
        lng += flat_nodes[i + 1]
        nodes.append((lat / scale, lng / scale))
    flat_edges: list[int] = data["edges"]  # type: ignore[assignment]
    edges: list[tuple[int, int, list[tuple[float, float]]]] = []
    i = 0
    while i < len(flat_edges):
        a, b, k = flat_edges[i : i + 3]
        i += 3
        lat, lng = round(nodes[a][0] * scale), round(nodes[a][1] * scale)
        shape = []
        for _ in range(k):
            lat += flat_edges[i]
            lng += flat_edges[i + 1]
            i += 2
            shape.append((lat / scale, lng / scale))
        edges.append((a, b, shape))
    return SimpleGraph(nodes=nodes, edges=edges)


def _length(points: list[tuple[float, float]]) -> float:
    return sum(haversine_meters(*p, *q) for p, q in itertools.pairwise(points))


def _douglas_peucker(
    points: list[tuple[float, float]], tolerance: float
) -> list[tuple[float, float]]:
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        lo, hi = stack.pop()
        far, far_distance = -1, tolerance
        for i in range(lo + 1, hi):
            distance = _off_line(points[i], points[lo], points[hi])
            if distance > far_distance:
                far, far_distance = i, distance
        if far >= 0:
            keep[far] = True
            stack += [(lo, far), (far, hi)]
    return [p for p, k in zip(points, keep, strict=True) if k]


def _off_line(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    """Meters from ``p`` to the segment ``a``-``b`` (flat-earth, fine at city scale)."""
    cos = math.cos(math.radians(a[0]))
    ax, ay = a[1] * cos * 111_320, a[0] * 111_320
    bx, by = b[1] * cos * 111_320, b[0] * 111_320
    px, py = p[1] * cos * 111_320, p[0] * 111_320
    dx, dy = bx - ax, by - ay
    length_sq = dx * dx + dy * dy
    t = 0.0 if length_sq == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def main(argv: list[str] | None = None) -> int:
    """``build-walk-graph <city>``: write the city's footpath graph next to its pack."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("city", help="city slug or r<OSM relation id>")
    parser.add_argument("--walking-opl", type=Path, help="default: build/raw/<city>/walking.opl")
    parser.add_argument("--out", type=Path, help="also copy the file to this directory")
    args = parser.parse_args(argv)

    city = get_city(args.city)
    walking_opl = args.walking_opl or BUILD_DIR / "raw" / city.slug / "walking.opl"
    if not walking_opl.exists():
        print(f"Walking network not found at {walking_opl}.", file=sys.stderr)
        return 1
    with walking_opl.open(encoding="utf-8") as lines:
        full = WalkGraph.from_elements(read_opl(lines))
    simple = simplify(full)
    data = serialize(simple)
    size = len(gzip.compress(data))
    print(
        f"Footpath graph: {len(full)} vertices -> {len(simple.nodes)} junctions, "
        f"{len(simple.edges)} edges; {len(data):,} bytes raw, {size:,} gzipped.",
        file=sys.stderr,
    )
    if size > MAX_COMPRESSED_BYTES:
        print(f"Over the {MAX_COMPRESSED_BYTES:,} byte limit.", file=sys.stderr)
        return 1
    name = f"{pack_id(city.slug).replace('@', '.')}.walk.json"
    for target in [BUILD_DIR / name, *([args.out / name] if args.out else [])]:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        print(f"Wrote {target}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
