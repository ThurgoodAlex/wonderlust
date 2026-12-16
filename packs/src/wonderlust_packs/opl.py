"""Read OSM data in osmium's OPL text format (``osmium cat -f opl``).

The Action builds the walking network from a Geofabrik extract with ``osmium`` and hands it
over as OPL, which needs no Python dependency to read. Each line is one object, e.g.::

    n123 v1 dV c1 t2026-01-01T00:00:00Z i1 u T x14.4211 y50.0874
    w456 v1 dV c1 t2026-01-01T00:00:00Z i1 u Thighway=footway,name=Na%20%Příkopě Nn123,n124
"""

import re
from collections.abc import Iterable, Iterator
from typing import Any

_ESCAPE = re.compile(r"%([0-9a-fA-F]+)%")


def _unescape(text: str) -> str:
    return _ESCAPE.sub(lambda m: chr(int(m.group(1), 16)), text)


def _tags(field: str) -> dict[str, str]:
    if not field:
        return {}
    tags: dict[str, str] = {}
    for pair in field.split(","):
        key, _, value = pair.partition("=")
        tags[_unescape(key)] = _unescape(value)
    return tags


def read_opl(lines: Iterable[str]) -> Iterator[dict[str, Any]]:
    """Yield nodes and ways shaped like Overpass JSON elements. Relations are skipped."""
    for line in lines:
        fields = line.split()
        if not fields:
            continue
        kind, osm_id = fields[0][0], int(fields[0][1:])
        by_prefix = {field[0]: field[1:] for field in fields[1:]}
        if kind == "n":
            if by_prefix.get("x") and by_prefix.get("y"):
                yield {
                    "type": "node",
                    "id": osm_id,
                    "lat": float(by_prefix["y"]),
                    "lon": float(by_prefix["x"]),
                }
        elif kind == "w":
            refs = by_prefix.get("N", "")
            yield {
                "type": "way",
                "id": osm_id,
                "nodes": [int(ref[1:]) for ref in refs.split(",") if ref],
                "tags": _tags(by_prefix.get("T", "")),
            }


_KINDS = {"n": "node", "w": "way", "r": "relation"}


def read_tags(lines: Iterable[str]) -> dict[str, dict[str, str]]:
    """Tags of every object, keyed by OSM id as packs write it (``node/123``)."""
    tags: dict[str, dict[str, str]] = {}
    for line in lines:
        fields = line.split()
        if not fields or fields[0][0] not in _KINDS:
            continue
        by_prefix = {field[0]: field[1:] for field in fields[1:]}
        tags[f"{_KINDS[fields[0][0]]}/{fields[0][1:]}"] = _tags(by_prefix.get("T", ""))
    return tags
