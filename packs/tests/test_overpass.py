import json
from pathlib import Path

from wonderlust_packs.cities import get_city
from wonderlust_packs.overpass import fetch, places_query


def test_places_query_targets_the_city_area() -> None:
    city = get_city("prague")
    assert city.overpass_area_ids == (3_600_435_514,)
    assert "area(id:3600435514);" in places_query(city)


def test_places_query_joins_several_boundaries() -> None:
    # New York's pack covers Manhattan and Brooklyn, two borough boundaries.
    query = places_query(get_city("new-york"))
    assert "(area(id:3608398124);area(id:3600369518);)->.city;" in query


def test_fetch_reads_cache_without_network(tmp_path: Path) -> None:
    cache = tmp_path / "places.json"
    cache.write_text(json.dumps({"elements": []}))
    assert fetch("ignored", cache) == {"elements": []}
