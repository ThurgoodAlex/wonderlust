import pytest

from wonderlust_packs.categories import classify


@pytest.mark.parametrize(
    ("tags", "expected"),
    [
        ({"tourism": "museum"}, "museum"),
        ({"tourism": "viewpoint"}, "viewpoint"),
        ({"amenity": "pub"}, "bar"),
        ({"shop": "books"}, "bookshop"),
        ({"shop": "second_hand"}, "vintage"),
        ({"leisure": "garden"}, "park"),
        ({"historic": "castle", "tourism": "attraction"}, "castle"),
        ({"tourism": "museum", "amenity": "cafe"}, "museum"),
        ({"tourism": "attraction"}, "attraction"),
    ],
)
def test_classifies_named_places(tags: dict[str, str], expected: str) -> None:
    assert classify({"name": "X", **tags}) == expected


def test_unnamed_places_are_skipped() -> None:
    assert classify({"tourism": "museum"}) is None


def test_private_places_are_skipped() -> None:
    assert classify({"name": "X", "leisure": "garden", "access": "private"}) is None
    assert classify({"name": "X", "leisure": "garden", "garden:type": "residential"}) is None


def test_memorials_and_churches_need_to_be_notable() -> None:
    assert classify({"name": "X", "historic": "memorial"}) is None
    assert classify({"name": "X", "historic": "memorial", "wikidata": "Q1"}) == "memorial"
    assert classify({"name": "X", "amenity": "place_of_worship"}) is None
    assert classify({"name": "X", "amenity": "place_of_worship", "heritage": "2"}) == "church"


def test_unrelated_tags_are_skipped() -> None:
    assert classify({"name": "X", "amenity": "fast_food"}) is None


def test_only_notable_squares_are_sights() -> None:
    assert classify({"name": "Marienplatz", "place": "square", "wikidata": "Q152813"}) == (
        "attraction"
    )
    assert classify({"name": "Some Platz", "place": "square"}) is None
