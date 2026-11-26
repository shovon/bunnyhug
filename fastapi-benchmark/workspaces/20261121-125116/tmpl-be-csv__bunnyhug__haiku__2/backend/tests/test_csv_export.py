import csv
import io
import uuid
from datetime import datetime, timezone

from app.csv_export import ITEM_CSV_COLUMNS, items_to_csv
from app.models import Item


def _parse(text: str) -> list[list[str]]:
    return list(csv.reader(io.StringIO(text)))


def test_items_to_csv_header_only_when_no_items() -> None:
    assert _parse(items_to_csv([])) == [list(ITEM_CSV_COLUMNS)]


def test_items_to_csv_renders_fields() -> None:
    item_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    created = datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
    item = Item(
        id=item_id,
        title="Hello, world",
        description=None,
        owner_id=owner_id,
        created_at=created,
    )
    rows = _parse(items_to_csv([item]))
    assert rows[1] == [
        str(item_id),
        "Hello, world",
        "",
        str(owner_id),
        created.isoformat(),
    ]


def test_items_to_csv_neutralizes_formula_prefixes() -> None:
    item = Item(title="=HYPERLINK(\"x\")", description="+1", owner_id=uuid.uuid4())
    rows = _parse(items_to_csv([item]))
    assert rows[1][1] == "'=HYPERLINK(\"x\")"
    assert rows[1][2] == "'+1"


def test_items_to_csv_does_not_alter_plain_text() -> None:
    item = Item(title="plain", description="text", owner_id=uuid.uuid4())
    rows = _parse(items_to_csv([item]))
    assert rows[1][1] == "plain"
    assert rows[1][2] == "text"
