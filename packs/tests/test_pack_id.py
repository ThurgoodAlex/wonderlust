import pytest

from wonderlust_packs import PACK_FORMAT_VERSION, pack_id


def test_pack_id_uses_current_format_version() -> None:
    assert pack_id("Prague") == f"prague@v{PACK_FORMAT_VERSION}"


def test_pack_id_allows_hyphenated_slugs() -> None:
    assert pack_id("new-york", version=2) == "new-york@v2"


@pytest.mark.parametrize("bad", ["", "  ", "prague/../x", "münchen!"])
def test_pack_id_rejects_invalid_slugs(bad: str) -> None:
    with pytest.raises(ValueError):
        pack_id(bad)
