import json

from wonderlust_packs.cities import get_city
from wonderlust_packs.neighborhoods import Neighborhood
from wonderlust_packs.pack import build_pack, compressed_size, hours_parse_rate, serialize
from wonderlust_packs.places import Place

CITY = get_city("prague")
NEIGHBORHOODS = [Neighborhood("A", 50.0, 14.0), Neighborhood("B", 50.0, 14.1)]


def place(osm_id: str, lng: float, **tags: str) -> Place:
    return Place(osm_id, "Name", 50.0, lng, "cafe", {"name": "Name", "amenity": "cafe", **tags})


def make_pack() -> dict:
    places = [
        place("node/1", 14.0123456, opening_hours="Mo-Fr 08:00-18:00", cuisine="coffee_shop; cake"),
        place("node/2", 14.09, opening_hours="Mo-Su off", fee="no"),
        place("node/3", 14.05, opening_hours="by appointment", charge="250 CZK"),
    ]
    walking = [[(1, 120)], [(0, 120), (2, 300)], []]
    return build_pack(
        CITY,
        places,
        NEIGHBORHOODS,
        walking,
        osm_timestamp="2026-12-14T00:00:00Z",
        neighbors_per_place=30,
    )


def test_pack_header() -> None:
    pack = make_pack()
    assert pack["id"] == "prague@v1"
    assert "OpenStreetMap" in pack["attribution"]
    assert pack["walking"] == {"metersPerMinute": 75, "detourFactor": 1.3, "neighborsPerPlace": 30}
    assert pack["bbox"] == [50.0, 14.0123456, 50.0, 14.09]


def test_place_entries() -> None:
    first, second, third = make_pack()["places"]
    assert first["lng"] == 14.01235
    assert first["neighborhood"] == 0 and second["neighborhood"] == 1
    assert first["hours"] == [[d, 480, 1080] for d in range(5)]
    assert first["cuisine"] == ["coffee_shop", "cake"]
    assert second["hours"] == []  # parsed: always closed
    assert third["hours"] is None and third["openingHours"] == "by appointment"
    assert second["walk"] == [0, 120, 2, 300]
    assert "cuisine" not in second
    assert "fee" not in first
    assert second["fee"] is False
    assert third["fee"] is True


def test_serialization_is_compact_and_deterministic() -> None:
    data = serialize(make_pack())
    assert data == serialize(make_pack())
    assert b": " not in data
    assert json.loads(data)["places"][0]["osmId"] == "node/1"
    assert 0 < compressed_size(data) < len(data)


def test_hours_parse_rate_counts_only_tagged_places() -> None:
    # node/3's "by appointment" can't be parsed; places without a tag don't count.
    assert hours_parse_rate(make_pack()) == 2 / 3
    assert hours_parse_rate({"places": []}) == 1.0
