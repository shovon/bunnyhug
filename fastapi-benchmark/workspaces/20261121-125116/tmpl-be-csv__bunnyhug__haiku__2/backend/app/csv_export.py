"""
Pure CSV rendering for items. No I/O happens here; callers pass rows in and
get a string out.
"""

import csv
import io
from collections.abc import Sequence
from datetime import datetime
from typing import Any

from app.models import Item

ITEM_CSV_COLUMNS: tuple[str, ...] = (
    "id",
    "title",
    "description",
    "owner_id",
    "created_at",
)

# Spreadsheet applications treat cells starting with these characters as formulas.
_FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")


def _neutralize_formula(text: str) -> str:
    if text.startswith(_FORMULA_PREFIXES):
        return "'" + text
    return text


def _to_cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, str):
        return _neutralize_formula(value)
    return str(value)


def _item_row(item: Item) -> list[Any]:
    return [item.id, item.title, item.description, item.owner_id, item.created_at]


def items_to_csv(items: Sequence[Item]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(ITEM_CSV_COLUMNS)
    for item in items:
        writer.writerow([_to_cell(value) for value in _item_row(item)])
    return buffer.getvalue()
