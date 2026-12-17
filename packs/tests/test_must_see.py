import json

import pytest

from wonderlust_packs import must_see
from wonderlust_packs.must_see import (
    Fame,
    Overrides,
    fame_score,
    fetch_fame,
    load_overrides,
    main,
    mark_must_sees,
    rank_must_sees,
    save_fame,
)
from wonderlust_packs.pack import serialize


def place(osm_id: str, name: str, lat: float = 48.0, lng: float = 11.0, **extra) -> dict:
    return {
        "osmId": osm_id,
        "name": name,
        "lat": lat,
        "lng": lng,
        "category": "attraction",
        "chain": False,
        "signals": {"tagCount": 5},
        **extra,
    }


def fame(qid: str, sitelinks: int, views: int | None = 0, **extra) -> Fame:
    return Fame(
        **{
            "qid": qid,
            "sitelinks": sitelinks,
            "views": views,
            "person": False,
            "offset_meters": 10,
            "named": True,
            **extra,
        }
    )


def test_more_editions_and_readers_score_higher() -> None:
    assert fame_score(fame("Q1", 80), "museum") > fame_score(fame("Q1", 20), "museum")
    assert fame_score(fame("Q1", 20, 60_000), "park") > fame_score(fame("Q1", 20, 600), "park")


def test_evening_venues_rank_a_little_lower() -> None:
    assert fame_score(fame("Q1", 40), "theatre") < fame_score(fame("Q1", 40), "museum")


def test_a_small_city_stops_well_short_of_its_top_sight() -> None:
    places = [place("way/1", "Fortress"), place("way/2", "Side chapel", lng=11.1)]
    signals = {"way/1": fame("Q1", 40, 6000), "way/2": fame("Q2", 3)}
    assert rank_must_sees(places, signals) == ["way/1"]


def test_ranks_by_fame_and_keeps_the_top_few() -> None:
    places = [
        place("way/1", "Castle"),
        place("way/2", "Chapel", lng=11.1),
        place("way/3", "Bridge", lng=11.2),
    ]
    signals = {"way/1": fame("Q1", 90), "way/2": fame("Q2", 3), "way/3": fame("Q3", 50)}
    assert rank_must_sees(places, signals, count=2) == ["way/1", "way/3"]


def test_skips_items_that_are_not_this_place() -> None:
    places = [
        place("node/1", "Jan Hus statue"),
        place("node/2", "Café on the square", lng=11.1),
        place("node/3", "Brand store", lng=11.2, chain=True),
        place("node/4", "Old church", lng=11.3),
        place("node/5", "Unlinked", lng=11.4),
        place("node/6", "Red pandas", lng=11.5),  # enclosure tagged with the species
        place("node/7", "Abbey kitchen", lng=11.6, category="restaurant"),
    ]
    signals = {
        "node/1": fame("Q1", 100, person=True),
        "node/2": fame("Q2", 100, offset_meters=5000),
        "node/3": fame("Q3", 100),
        "node/4": fame("Q4", 5),
        "node/6": fame("Q6", 100, offset_meters=None),
        "node/7": fame("Q7", 100, named=False),
    }
    assert rank_must_sees(places, signals) == ["node/4"]


def test_a_famous_restaurant_with_its_own_item_counts() -> None:
    places = [place("node/1", "Hofbräuhaus", category="restaurant")]
    assert rank_must_sees(places, {"node/1": fame("Q1", 19)}) == ["node/1"]


def test_parks_may_sit_further_from_their_items_point() -> None:
    places = [place("way/1", "English Garden", category="park"), place("way/2", "Hall", lng=11.1)]
    signals = {
        "way/1": fame("Q1", 40, offset_meters=1700),
        "way/2": fame("Q2", 40, offset_meters=1700),
    }
    assert rank_must_sees(places, signals) == ["way/1"]


def test_one_pick_per_item_and_none_named_after_a_nearby_pick() -> None:
    places = [
        place("relation/1", "Deutsches Museum"),
        place("node/2", "Deutsches Museum", lat=48.001, **{"signals": {"tagCount": 2}}),
        place("node/3", "Café Exponat Deutsches Museum", lat=48.002),
        place("way/4", "Deutsches Museum Verkehrszentrum", lat=48.1),  # 11 km away: its own sight
    ]
    signals = {
        "relation/1": fame("Q1", 60),
        "node/2": fame("Q1", 60),
        "node/3": fame("Q3", 55),
        "way/4": fame("Q4", 10),
    }
    assert rank_must_sees(places, signals) == ["relation/1", "way/4"]


def test_overrides_add_and_remove() -> None:
    places = [
        place("way/1", "Famous office"),
        place("way/2", "Sight", lng=11.1),
        place("node/3", "Beloved market", lng=11.2),
    ]
    signals = {"way/1": fame("Q1", 90), "way/2": fame("Q2", 40)}
    overrides = Overrides(add=frozenset({"node/3"}), remove=frozenset({"way/1"}))
    assert rank_must_sees(places, signals, overrides, count=2) == ["way/2", "node/3"]


def test_load_overrides_reads_a_city_section(tmp_path) -> None:
    path = tmp_path / "overrides.toml"
    path.write_text('[munich]\nadd = ["way/1"]\nremove = ["node/2"]\n', encoding="utf-8")
    assert load_overrides("munich", path) == Overrides(frozenset({"way/1"}), frozenset({"node/2"}))
    assert load_overrides("prague", path) == Overrides()


def test_the_committed_overrides_file_parses() -> None:
    for city in ("prague", "vienna", "salzburg", "munich", "new-york"):
        load_overrides(city)


def test_marks_exactly_the_picks() -> None:
    pack = {"places": [{"osmId": "way/1", "mustSee": True}, {"osmId": "way/2"}]}
    mark_must_sees(pack, ["way/2"])
    assert pack["places"] == [{"osmId": "way/1"}, {"osmId": "way/2", "mustSee": True}]


def fake_api(url: str, params: dict[str, str]) -> dict:
    if params["action"] == "wbgetentities" and params["props"] == "sitelinks":
        return {
            "entities": {
                "Q1": {
                    "sitelinks": {
                        "enwiki": {"title": "Old Castle"},
                        "dewiki": {},
                        "cswiki": {},
                        "commonswiki": {},
                        "enwikivoyage": {},
                    }
                },
                "Q2": {"sitelinks": {"dewiki": {}}},
                "Q9": {"missing": ""},
            }
        }
    if params["action"] == "wbgetentities":
        coords = {"latitude": 48.0, "longitude": 11.0}
        return {
            "entities": {
                "Q1": {
                    "labels": {"de": {"value": "Alte Burg"}},
                    "aliases": {"en": [{"value": "The Castle"}]},
                    "claims": {
                        "P625": [
                            {"mainsnak": {"snaktype": "value", "datavalue": {"value": coords}}}
                        ]
                    },
                },
                "Q2": {
                    "claims": {
                        "P31": [
                            {
                                "mainsnak": {
                                    "snaktype": "value",
                                    "datavalue": {"value": {"id": "Q5"}},
                                }
                            }
                        ]
                    }
                },
            }
        }
    assert params["prop"] == "pageviews"
    if "pvipcontinue" not in params:
        return {
            "query": {
                "redirects": [{"from": "Old Castle", "to": "Old Castle (Town)"}],
                "pages": [
                    {
                        "title": "Old Castle (Town)",
                        "pageviews": {"2026-12-01": 100, "2026-12-02": None},
                    }
                ],
            },
            "continue": {"pvipcontinue": "x", "continue": "||"},
        }
    return {"query": {"pages": [{"title": "Old Castle (Town)", "pageviews": {"2026-12-03": 20}}]}}


def test_fetch_fame_reads_sitelinks_claims_and_views() -> None:
    places = [place("way/1", "Castle"), place("node/2", "Statue"), place("node/3", "Ghost")]
    tags = {"way/1": {"wikidata": "Q1"}, "node/2": {"wikidata": "Q2"}, "node/3": {"wikidata": "Q9"}}
    signals = fetch_fame(places, tags, fake_api)
    assert signals == {
        "way/1": Fame("Q1", sitelinks=3, views=120, person=False, offset_meters=0, named=True),
        "node/2": Fame("Q2", sitelinks=1, views=None, person=True, offset_meters=None, named=False),
    }


def test_cli_ranks_from_saved_signals(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(must_see, "MUST_SEE_DIR", tmp_path)
    monkeypatch.setattr(must_see, "OVERRIDES", tmp_path / "none.toml")
    save_fame({"way/1": fame("Q1", 50)}, tmp_path / "munich.json")
    path = tmp_path / "munich.v1.json"
    path.write_bytes(
        serialize(
            {
                "id": "munich@v1",
                "city": "Munich",
                "places": [place("way/1", "Castle"), place("way/2", "Shop")],
            }
        )
    )
    assert main(["munich", str(path)]) == 0
    marked = [p["osmId"] for p in json.loads(path.read_text())["places"] if p.get("mustSee")]
    assert marked == ["way/1"]


def test_cli_needs_signals(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(must_see, "MUST_SEE_DIR", tmp_path)
    path = tmp_path / "munich.v1.json"
    path.write_bytes(serialize({"id": "munich@v1", "city": "Munich", "places": []}))
    with pytest.raises(SystemExit):
        main(["munich", str(path)])


def test_signals_of_on_demand_cities_stay_with_the_build() -> None:
    from wonderlust_packs.cities import RAW_DIR
    from wonderlust_packs.must_see import MUST_SEE_DIR, signals_path

    assert signals_path("prague") == MUST_SEE_DIR / "prague.json"
    assert signals_path("r5400890") == RAW_DIR / "r5400890" / "fame.json"
