import csv
import io
from collections.abc import Iterable
from typing import Protocol


class ItemRow(Protocol):
    id: object
    title: str
    description: str | None
    created_at: object


HEADER = ["id", "title", "description", "created_at"]
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value: object) -> str:
    """Neutralise spreadsheet formula injection in user-supplied text."""
    text = "" if value is None else str(value)
    return "'" + text if text.startswith(_FORMULA_PREFIXES) else text


def items_to_csv(items: Iterable[ItemRow]) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(HEADER)
    for item in items:
        writer.writerow(
            [
                item.id,
                safe_cell(item.title),
                safe_cell(item.description),
                item.created_at,
            ]
        )
    return out.getvalue()
