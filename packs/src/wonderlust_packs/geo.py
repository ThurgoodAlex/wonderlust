"""Small geometry helpers. Distances match the engine's ``haversineMeters``."""

import math

EARTH_RADIUS_METERS = 6_371_008.8


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    h = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lng / 2) ** 2
    )
    return 2 * EARTH_RADIUS_METERS * math.asin(min(1.0, math.sqrt(h)))


class GridIndex:
    """Buckets points into cells of roughly ``cell_meters`` for fast nearest-neighbour lookups."""

    def __init__(self, points: list[tuple[float, float]], cell_meters: float) -> None:
        self._points = points
        self._cell_meters = cell_meters
        mean_lat = sum(lat for lat, _ in points) / len(points) if points else 0.0
        self._cell_lat = cell_meters / 111_320
        self._cell_lng = cell_meters / (111_320 * max(0.1, math.cos(math.radians(mean_lat))))
        self._cells: dict[tuple[int, int], list[int]] = {}
        for index, (lat, lng) in enumerate(points):
            self._cells.setdefault(self._cell(lat, lng), []).append(index)

    def _cell(self, lat: float, lng: float) -> tuple[int, int]:
        return (math.floor(lat / self._cell_lat), math.floor(lng / self._cell_lng))

    def nearest(self, lat: float, lng: float, k: int, max_rings: int = 50) -> list[int]:
        """Indices of up to ``k`` nearest points, closest first (ties broken by index)."""
        if not self._points:
            return []
        row, col = self._cell(lat, lng)
        found: list[tuple[float, int]] = []
        for ring in range(max_rings + 1):
            for cell in _ring_cells(row, col, ring):
                for index in self._cells.get(cell, ()):
                    p_lat, p_lng = self._points[index]
                    found.append((haversine_meters(lat, lng, p_lat, p_lng), index))
            # Every point outside the rings searched so far is at least ``ring`` cells away.
            if len(found) >= k:
                found.sort()
                # Slightly under a full ring, since cell widths vary a little with latitude.
                reach = ring * self._cell_meters * 0.95
                if found[k - 1][0] <= reach or ring == max_rings:
                    break
        found.sort()
        return [index for _, index in found[:k]]


def _ring_cells(row: int, col: int, ring: int) -> list[tuple[int, int]]:
    if ring == 0:
        return [(row, col)]
    cells = []
    for d in range(-ring, ring + 1):
        cells.extend([(row - ring, col + d), (row + ring, col + d)])
    for d in range(-ring + 1, ring):
        cells.extend([(row + d, col - ring), (row + d, col + ring)])
    return cells
