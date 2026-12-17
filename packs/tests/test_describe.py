from typing import Any

import pytest

from wonderlust_packs.describe import (
    WikidataItem,
    add_descriptions,
    clean_extract,
    describe,
    fetch_extracts,
    fetch_wikidata,
    kind_of,
    print_ids,
)


@pytest.mark.parametrize(
    ("tags", "kind"),
    [
        ({"amenity": "pub"}, "Pub"),
        ({"amenity": "biergarten"}, "Beer garden"),
        ({"amenity": "cafe"}, "Café"),
        ({"amenity": "restaurant", "cuisine": "czech"}, "Restaurant"),
        ({"tourism": "museum", "museum": "art"}, "Art museum"),
        ({"tourism": "museum", "museum": "open_air"}, "Open-air museum"),
        ({"tourism": "museum", "museum": "something_odd"}, "Museum"),
        ({"tourism": "gallery"}, "Art gallery"),
        ({"historic": "castle", "castle_type": "palace"}, "Palace"),
        ({"historic": "castle", "castle_type": "fortress"}, "Fortress"),
        ({"historic": "castle"}, "Castle"),
        ({"historic": "memorial", "memorial": "statue"}, "Statue"),
        ({"historic": "memorial", "memorial": "plaque"}, "Memorial plaque"),
        ({"historic": "memorial"}, "Memorial"),
        ({"historic": "city_gate"}, "City gate"),
        (
            {"amenity": "place_of_worship", "religion": "christian", "denomination": "catholic"},
            "Catholic church",
        ),
        ({"amenity": "place_of_worship", "building": "cathedral"}, "Cathedral"),
        ({"amenity": "place_of_worship", "religion": "jewish"}, "Synagogue"),
        (
            {"amenity": "place_of_worship", "building": "chapel", "denomination": "hussite"},
            "Hussite chapel",
        ),
        ({"leisure": "garden"}, "Garden"),
        ({"shop": "second_hand"}, "Second-hand shop"),
        ({"shop": "music"}, "Record shop"),
        ({"place": "square", "tourism": "attraction"}, "Square"),
        ({"tourism": "attraction", "man_made": "tower"}, "Tower"),
        ({"tourism": "attraction"}, "Sight"),
        ({"shop": "bakery"}, None),
    ],
)
def test_kind_of(tags: dict[str, str], kind: str | None) -> None:
    assert kind_of({"name": "X", **tags}) == kind


def test_clean_extract_drops_pronunciations_and_keeps_dates() -> None:
    text = (
        "Prague Castle (Czech: Pražský hrad; [\u02c8pra\u0283ski\u02d0 \u02c8\u0266rat]) "
        "is a castle complex in Prague "
        "(built 9th century), Czech Republic.\n\nIt is the official office of the President."
    )
    assert clean_extract(text) == (
        "Prague Castle is a castle complex in Prague (built 9th century), Czech Republic. "
        "It is the official office of the President."
    )


def test_clean_extract_stops_at_a_sentence_within_the_limit() -> None:
    first = "A " + "very " * 40 + "long first sentence."
    text = f"{first} Second sentence that would not fit. Third."
    assert clean_extract(text, max_chars=len(first) + 5) == first


def test_clean_extract_cuts_a_single_long_sentence_at_a_word() -> None:
    text = "Word " * 100
    cleaned = clean_extract(text, max_chars=50)
    assert cleaned == "Word " * 9 + "Word…"


def test_clean_extract_keeps_abbreviations_inside_a_sentence() -> None:
    text = "St. Vitus Cathedral is a church. It is big."
    assert clean_extract(text, max_chars=40) == "St. Vitus Cathedral is a church."


def test_fetch_wikidata_batches_and_follows_redirects() -> None:
    calls: list[dict[str, str]] = []

    def get_json(url: str, params: dict[str, str]) -> Any:
        calls.append(params)
        assert "wikidata.org" in url
        ids = params["ids"].split("|")
        entities: dict[str, Any] = {}
        for qid in ids:
            if qid == "Q2":
                entities["Q3"] = {
                    "id": "Q3",
                    "redirects": {"from": "Q2", "to": "Q3"},
                    "descriptions": {"en": {"value": "castle complex in Prague"}},
                    "sitelinks": {"enwiki": {"title": "Prague Castle"}},
                }
            elif qid == "Q9":
                entities["Q9"] = {"id": "Q9", "missing": ""}
            else:
                entities[qid] = {"id": qid, "descriptions": {}, "sitelinks": {}}
        return {"entities": entities}

    items = fetch_wikidata(["Q1", "Q2", "Q9", *[f"Q{n}" for n in range(100, 160)]], get_json)
    assert len(calls) == 2
    assert items["Q2"] == WikidataItem("castle complex in Prague", "Prague Castle")
    assert items["Q1"] == WikidataItem(None, None)
    assert "Q9" not in items


def test_fetch_extracts_maps_requested_titles_through_redirects() -> None:
    def get_json(url: str, params: dict[str, str]) -> Any:
        assert "en.wikipedia.org" in url
        assert params["titles"] == "Old_Town_Square|Prague Castle"
        return {
            "query": {
                "normalized": [{"from": "Old_Town_Square", "to": "Old Town Square"}],
                "redirects": [{"from": "Old Town Square", "to": "Old Town Square (Prague)"}],
                "pages": [
                    {"title": "Old Town Square (Prague)", "extract": "A square."},
                    {"title": "Prague Castle", "extract": ""},
                ],
            }
        }

    assert fetch_extracts(["Old_Town_Square", "Prague Castle"], get_json) == {
        "Old_Town_Square": "A square."
    }


def test_describe_prefers_wikipedia_then_osm_then_wikidata() -> None:
    items = {"Q1": WikidataItem("church in Prague", "St. Nicholas Church")}
    extracts = {"St. Nicholas Church": "St. Nicholas Church is a Baroque church."}
    tags = {"wikidata": "Q1", "description:en": "Big church"}
    assert describe(tags, items, extracts, english=False) == {
        "text": "St. Nicholas Church is a Baroque church.",
        "source": "wikipedia",
        "title": "St. Nicholas Church",
    }
    assert describe(tags, items, {}, english=False) == {"text": "Big church", "source": "osm"}
    assert describe({"wikidata": "Q1"}, items, {}, english=False) == {
        "text": "Church in Prague",
        "source": "wikidata",
    }
    assert describe({}, items, extracts, english=False) is None


def test_describe_reads_the_plain_description_tag_only_in_english_cities() -> None:
    tags = {"description": "Kavárna s posezením"}
    assert describe(tags, {}, {}, english=False) is None
    assert describe({"description": "Cozy bar"}, {}, {}, english=True) == {
        "text": "Cozy bar",
        "source": "osm",
    }


def test_describe_uses_an_english_wikipedia_tag_without_wikidata() -> None:
    tags = {"wikipedia": "en:Charles Bridge#History"}
    assert describe(tags, {}, {"Charles Bridge": "A bridge."}, english=False) == {
        "text": "A bridge.",
        "source": "wikipedia",
        "title": "Charles Bridge",
    }


def test_add_descriptions_patches_the_pack() -> None:
    pack = {
        "id": "prague@v1",
        "places": [
            {"osmId": "node/1", "name": "U Fleků"},
            {"osmId": "way/2", "name": "Prague Castle"},
            {"osmId": "node/3", "name": "Gone from the extract"},
        ],
    }
    tags = {
        "node/1": {"name": "U Fleků", "amenity": "pub"},
        "way/2": {"name": "Prague Castle", "historic": "castle", "wikidata": "Q2"},
    }

    def get_json(url: str, params: dict[str, str]) -> Any:
        if "wikidata" in url:
            return {
                "entities": {
                    "Q2": {
                        "id": "Q2",
                        "descriptions": {"en": {"value": "castle complex"}},
                        "sitelinks": {"enwiki": {"title": "Prague Castle"}},
                        "claims": {
                            "P18": [
                                {
                                    "rank": "deprecated",
                                    "mainsnak": {"datavalue": {"value": "Old.jpg"}},
                                },
                                {
                                    "rank": "normal",
                                    "mainsnak": {"datavalue": {"value": "Hrad.jpg"}},
                                },
                            ]
                        },
                    }
                }
            }
        if "commons" in url:
            assert params["titles"] == "File:Hrad.jpg"
            info = {
                "thumburl": "https://upload.wikimedia.org/640px-Hrad.jpg",
                "mime": "image/jpeg",
                "extmetadata": {
                    "Artist": {"value": "Ann"},
                    "LicenseShortName": {"value": "CC BY 4.0"},
                },
            }
            return {"query": {"pages": [{"title": "File:Hrad.jpg", "imageinfo": [info]}]}}
        return {"query": {"pages": [{"title": "Prague Castle", "extract": "A castle."}]}}

    stats = add_descriptions(pack, tags, get_json)
    assert pack["places"] == [
        {"osmId": "node/1", "name": "U Fleků", "kind": "Pub"},
        {
            "osmId": "way/2",
            "name": "Prague Castle",
            "kind": "Castle",
            "about": {"text": "A castle.", "source": "wikipedia", "title": "Prague Castle"},
            "photo": {
                "url": "https://upload.wikimedia.org/640px-Hrad.jpg",
                "file": "Hrad.jpg",
                "credit": "Ann",
                "license": "CC BY 4.0",
            },
        },
        {"osmId": "node/3", "name": "Gone from the extract"},
    ]
    assert stats["wikipedia"] == 1
    assert stats["photo"] == 1
    assert stats["no tags"] == 1


def test_print_ids_writes_osmium_ids(capsys: pytest.CaptureFixture[str]) -> None:
    pack = {"places": [{"osmId": "node/1"}, {"osmId": "way/2"}, {"osmId": "relation/3"}]}
    print_ids(pack)
    assert capsys.readouterr().out == "n1\nw2\nr3\n"


def test_clean_extract_drops_a_sentence_cut_after_an_abbreviation() -> None:
    text = "Vyšehrad is a fort. It was founded early. Inside the fort are the Basilica of St."
    assert clean_extract(text) == "Vyšehrad is a fort. It was founded early."


def test_describe_skips_wikidata_descriptions_that_only_name_a_kind() -> None:
    items = {"Q1": WikidataItem("building", None), "Q2": WikidataItem("park in Prague", None)}
    assert describe({"wikidata": "Q1"}, items, {}, english=False) is None
    assert describe({"wikidata": "Q2"}, items, {}, english=False) == {
        "text": "Park in Prague",
        "source": "wikidata",
    }


def test_kinds_come_from_tags_alone() -> None:
    from wonderlust_packs.describe import add_kinds

    pack = {"places": [{"osmId": "node/1", "kind": "Old"}, {"osmId": "node/2"}]}
    add_kinds(pack, {"node/1": {"amenity": "pub"}})
    assert pack["places"] == [{"osmId": "node/1", "kind": "Pub"}, {"osmId": "node/2"}]
