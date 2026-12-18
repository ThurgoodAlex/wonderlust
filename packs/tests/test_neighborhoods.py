import pytest

from wonderlust_packs.neighborhoods import NeighborhoodLocator, extract_neighborhoods


def place_node(osm_id: int, name: str, place: str, lat: float, lng: float) -> dict:
    tags = {"name": name, "place": place}
    return {"type": "node", "id": osm_id, "lat": lat, "lon": lng, "tags": tags}


def test_extracts_suburbs_quarters_and_neighbourhoods_sorted_by_name() -> None:
    neighborhoods = extract_neighborhoods(
        [
            place_node(1, "Žižkov", "suburb", 50.08, 14.45),
            place_node(2, "Hradčany", "quarter", 50.09, 14.40),
            place_node(3, "Monti", "neighbourhood", 50.07, 14.41),
            place_node(4, "Praha", "city", 50.08, 14.42),
        ]
    )
    assert [n.name for n in neighborhoods] == ["Hradčany", "Monti", "Žižkov"]


def test_locates_nearest_neighborhood() -> None:
    neighborhoods = extract_neighborhoods(
        [place_node(1, "A", "suburb", 50.0, 14.0), place_node(2, "B", "suburb", 50.0, 14.1)]
    )
    locator = NeighborhoodLocator(neighborhoods)
    assert locator.locate(50.0, 14.02) == 0
    assert locator.locate(50.0, 14.09) == 1


def test_locator_needs_neighborhoods() -> None:
    with pytest.raises(ValueError):
        NeighborhoodLocator([])
