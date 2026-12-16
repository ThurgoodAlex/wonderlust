from typing import Any

from wonderlust_packs.photos import (
    fetch_page_images,
    fetch_photos,
    file_title,
    osm_commons_file,
    plain_text,
)


def test_file_title_normalises_names() -> None:
    assert file_title("Prague_Castle.jpg") == "File:Prague Castle.jpg"
    assert file_title("File:Prague Castle.jpg") == "File:Prague Castle.jpg"


def test_osm_commons_file_ignores_categories() -> None:
    assert osm_commons_file({"wikimedia_commons": "File:Tower.jpg"}) == "File:Tower.jpg"
    assert osm_commons_file({"wikimedia_commons": "Category:Towers"}) is None
    assert osm_commons_file({}) is None


def test_plain_text_strips_html() -> None:
    value = '<a href="//commons.wikimedia.org/wiki/User:Ann">Ann&nbsp;Smith</a>\n'
    assert plain_text(value) == "Ann Smith"


def test_fetch_page_images_follows_redirects() -> None:
    def get_json(url: str, params: dict[str, str]) -> Any:
        assert "en.wikipedia.org" in url
        assert params["pilicense"] == "free"
        return {
            "query": {
                "redirects": [{"from": "Old Bridge", "to": "Charles Bridge"}],
                "pages": [
                    {"title": "Charles Bridge", "pageimage": "Charles_Bridge.jpg"},
                    {"title": "No Image"},
                ],
            }
        }

    assert fetch_page_images(["Old Bridge", "No Image"], get_json) == {
        "Old Bridge": "File:Charles Bridge.jpg"
    }


def test_fetch_photos_keeps_credited_licensed_photos_only() -> None:
    def info(artist: str, license_name: str, mime: str = "image/jpeg") -> dict[str, Any]:
        return {
            "thumburl": "https://upload.wikimedia.org/thumb/640px-x.jpg?utm_source=commons.wikimedia.org",
            "mime": mime,
            "extmetadata": {
                "Artist": {"value": artist},
                "LicenseShortName": {"value": license_name},
            },
        }

    def get_json(url: str, params: dict[str, str]) -> Any:
        assert "commons.wikimedia.org" in url
        return {
            "query": {
                "normalized": [{"from": "File:A_b.jpg", "to": "File:A b.jpg"}],
                "pages": [
                    {"title": "File:A b.jpg", "imageinfo": [info("<b>Ann</b>", "CC BY-SA 4.0")]},
                    {"title": "File:No credit.jpg", "imageinfo": [info("", "CC0")]},
                    {"title": "File:Map.svg", "imageinfo": [info("Bo", "CC0", "image/svg+xml")]},
                    {"title": "File:Gone.jpg", "missing": True},
                ],
            }
        }

    files = ["File:A_b.jpg", "File:No credit.jpg", "File:Map.svg", "File:Gone.jpg"]
    assert fetch_photos(files, get_json) == {
        "File:A_b.jpg": {
            "url": "https://upload.wikimedia.org/thumb/640px-x.jpg",
            "file": "A b.jpg",
            "credit": "Ann",
            "license": "CC BY-SA 4.0",
        }
    }
