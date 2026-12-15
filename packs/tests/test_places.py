from wonderlust_packs.places import Place, extract_places


def node(osm_id: int, lat: float, lng: float, **tags: str) -> dict:
    return {"type": "node", "id": osm_id, "lat": lat, "lon": lng, "tags": tags}


def way(osm_id: int, lat: float, lng: float, **tags: str) -> dict:
    return {"type": "way", "id": osm_id, "center": {"lat": lat, "lon": lng}, "tags": tags}


def test_keeps_classified_places_sorted_by_osm_id() -> None:
    places = extract_places(
        [
            node(20, 50.0, 14.0, name="Café B", amenity="cafe"),
            node(3, 50.01, 14.0, name="Kiosk", amenity="fast_food"),
            way(5, 50.02, 14.0, name="Museum A", tourism="museum"),
            node(10, 50.03, 14.0, name="Books", shop="books"),
        ]
    )
    assert [p.osm_id for p in places] == ["node/10", "node/20", "way/5"]
    assert places[2].lat == 50.02


def test_point_and_outline_of_the_same_place_merge_into_the_better_tagged_one() -> None:
    places = extract_places(
        [
            node(1, 50.0, 14.0, name="Galerie", tourism="gallery"),
            way(2, 50.0002, 14.0, name="galerie", tourism="gallery", website="https://x"),
            node(3, 50.01, 14.0, name="Galerie", tourism="gallery"),  # 1 km away: different
        ]
    )
    assert [p.osm_id for p in places] == ["node/3", "way/2"]


def test_same_name_different_category_is_kept() -> None:
    places = extract_places(
        [
            node(1, 50.0, 14.0, name="U Fleků", amenity="pub"),
            node(2, 50.0, 14.0, name="U Fleků", amenity="restaurant"),
        ]
    )
    assert len(places) == 2


def test_signals_and_chain_flag() -> None:
    [place] = extract_places(
        [node(1, 50.0, 14.0, name="Chain", amenity="cafe", brand="Chain", wikidata="Q1")]
    )
    assert place.chain
    signals = place.signals()
    assert signals["wikidata"] is True
    assert signals["website"] is False
    assert signals["tagCount"] == 4


def make(**tags: str) -> Place:
    return Place("node/1", "Name", 50.0, 14.0, "museum", {"name": "Name", **tags})


def test_fee_reads_fee_and_charge_tags() -> None:
    assert make().fee is None
    assert make(fee="no").fee is False
    assert make(fee="yes").fee is True
    assert make(charge="12 EUR").fee is True
    # A price with fee=no is a contradiction in the data; trust neither.
    assert make(fee="no", charge="12 EUR").fee is None
    # Mixed or conditional values ("donation", "yes @ (Su)") say nothing simple.
    assert make(fee="donation").fee is None
    assert make(fee="yes @ (Sa-Su)").fee is None
