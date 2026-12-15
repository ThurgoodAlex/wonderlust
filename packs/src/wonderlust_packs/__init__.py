"""Wonderlust city pack builder: OSM -> filter -> enrich -> pack."""

PACK_FORMAT_VERSION = 1


def pack_id(city_slug: str, version: int = PACK_FORMAT_VERSION) -> str:
    """Return the identifier a trip stores to reference a city pack, e.g. ``prague@v1``."""
    slug = city_slug.strip().lower()
    if not slug or not slug.replace("-", "").isalnum():
        raise ValueError(f"invalid city slug: {city_slug!r}")
    return f"{slug}@v{version}"
