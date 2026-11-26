import csv
import io
import uuid
from datetime import datetime, timezone

from app.csv_export import ITEM_CSV_COLUMNS, items_to_csv
from app.models import ItemPublic


def _item(**overrides: object) -> ItemPublic:
    data: dict[str, object] = {
        "id": uuid.UUID("11111111-1111-1111-1111-111111111111"),
        "title": "t",
        "description": "d",
        "owner_id": uuid.UUID("22222222-2222-2222-2222-222222222222"),
        "created_at": datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc),
    }
    data.update(overrides)
    return ItemPublic(**data)  # type: ignore[arg-type]


def test_items_to_csv_empty_has_only_header() -> None:
    out = items_to_csv([])
    rows = list(csv.reader(io.StringIO(out)))
    assert rows == [list(ITEM_CSV_COLUMNS)]


def test_items_to_csv_escapes_special_characters() -> None:
    item = _item(title='a,b "quoted"', description="line1\nline2")
    rows = list(csv.reader(io.StringIO(items_to_csv([item]))))
    assert rows[1][1] == 'a,b "quoted"'
    assert rows[1][2] == "line1\nline2"


def test_items_to_csv_handles_missing_optional_fields() -> None:
    item = _item(description=None, created_at=None)
    rows = list(csv.reader(io.StringIO(items_to_csv([item]))))
    assert rows[1][2] == ""
    assert rows[1][4] == ""


def test_items_to_csv_formats_fields() -> None:
    item = _item()
    rows = list(csv.reader(io.StringIO(items_to_csv([item]))))
    assert rows[1] == [
        "11111111-1111-1111-1111-111111111111",
        "t",
        "d",
        "22222222-2222-2222-2222-222222222222",
        "2026-01-02T03:04:05+00:00",
    ]
