import json
from pathlib import Path

from wonderlust_packs.cities import get_city
from wonderlust_packs.overpass import fetch, places_query, walking_query


def test_queries_target_the_city_area() -> None:
    city = get_city("prague")
    assert city.overpass_area_id == 3_600_435_514
    for query in (places_query(city), walking_query(city)):
        assert "area(id:3600435514)" in query
        assert query.startswith("[out:json]")


def test_fetch_reads_cache_without_network(tmp_path: Path) -> None:
    cache = tmp_path / "places.json"
    cache.write_text(json.dumps({"elements": []}))
    assert fetch("ignored", cache) == {"elements": []}
