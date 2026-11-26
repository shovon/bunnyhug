from app.crud import (
    DUPLICATE_TITLE_SUFFIX,
    ITEM_TITLE_MAX_LENGTH,
    duplicate_title,
)


def test_duplicate_title_appends_suffix() -> None:
    assert duplicate_title("Foo") == "Foo (copy)"


def test_duplicate_title_stays_within_max_length() -> None:
    title = "x" * ITEM_TITLE_MAX_LENGTH
    result = duplicate_title(title)
    assert len(result) == ITEM_TITLE_MAX_LENGTH
    assert result.endswith(DUPLICATE_TITLE_SUFFIX)
