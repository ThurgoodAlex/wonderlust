"""Map OSM tags to the place categories the planner understands."""

from collections.abc import Mapping

# Checked in order: the first rule that matches decides the category. Sights come before
# food and shops so a museum café-bar is still filed as a museum.
_RULES: tuple[tuple[str, str, frozenset[str]], ...] = (
    ("museum", "tourism", frozenset({"museum"})),
    ("gallery", "tourism", frozenset({"gallery"})),
    ("zoo", "tourism", frozenset({"zoo"})),
    ("viewpoint", "tourism", frozenset({"viewpoint"})),
    ("castle", "historic", frozenset({"castle"})),
    ("historic", "historic", frozenset({"city_gate", "ruins", "archaeological_site"})),
    ("monument", "historic", frozenset({"monument"})),
    ("theatre", "amenity", frozenset({"theatre"})),
    ("park", "leisure", frozenset({"park", "garden"})),
    ("market", "amenity", frozenset({"marketplace"})),
    ("cafe", "amenity", frozenset({"cafe"})),
    ("restaurant", "amenity", frozenset({"restaurant"})),
    ("bar", "amenity", frozenset({"bar", "pub", "biergarten"})),
    ("nightclub", "amenity", frozenset({"nightclub"})),
    ("bookshop", "shop", frozenset({"books"})),
    ("vintage", "shop", frozenset({"second_hand", "antiques"})),
    ("records", "shop", frozenset({"music"})),
    ("attraction", "tourism", frozenset({"attraction"})),
)


def is_notable(tags: Mapping[str, str]) -> bool:
    """Has an encyclopedia entry or heritage listing (unlike most plaques and chapels)."""
    return any(key in tags for key in ("wikidata", "wikipedia", "heritage"))


def classify(tags: Mapping[str, str]) -> str | None:
    """Return the category for a place's tags, or ``None`` if it is not something to visit."""
    if not tags.get("name"):
        return None
    if tags.get("access") in {"private", "no"}:
        return None
    if tags.get("leisure") == "garden" and tags.get("garden:type") in {"residential", "private"}:
        return None
    for category, key, values in _RULES:
        if tags.get(key) in values:
            return category
    # Memorials and churches number in the thousands; only the notable ones are worth a visit.
    if tags.get("historic") == "memorial" and is_notable(tags):
        return "memorial"
    if tags.get("amenity") == "place_of_worship" and is_notable(tags):
        return "church"
    # Famous squares (Old Town Square, Marienplatz) are sights in their own right; most squares
    # are just street names.
    if tags.get("place") == "square" and is_notable(tags):
        return "attraction"
    return None
