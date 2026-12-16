from wonderlust_packs.opl import read_opl, read_tags

LINES = [
    "n1 v1 dV c1 t2026-01-01T00:00:00Z i1 u T x14.4211 y50.0874",
    "n2 v1 dV c1 t2026-01-01T00:00:00Z i1 u Tcrossing=zebra x14.4212 y50.0875",
    "n3 v1 dD c1 t2026-01-01T00:00:00Z i1 u T x y",
    "w10 v1 dV c1 t2026-01-01T00:00:00Z i1 u Thighway=footway,name=Na%20%Příkopě Nn1,n2",
    "r20 v1 dV c1 t2026-01-01T00:00:00Z i1 u Ttype=route Mw10@",
    "",
]


def test_reads_nodes_and_ways() -> None:
    elements = list(read_opl(LINES))
    assert elements == [
        {"type": "node", "id": 1, "lat": 50.0874, "lon": 14.4211},
        {"type": "node", "id": 2, "lat": 50.0875, "lon": 14.4212},
        {
            "type": "way",
            "id": 10,
            "nodes": [1, 2],
            "tags": {"highway": "footway", "name": "Na Příkopě"},
        },
    ]


def test_reads_tags_of_every_kind() -> None:
    assert read_tags(LINES) == {
        "node/1": {},
        "node/2": {"crossing": "zebra"},
        "node/3": {},
        "way/10": {"highway": "footway", "name": "Na Příkopě"},
        "relation/20": {"type": "route"},
    }
