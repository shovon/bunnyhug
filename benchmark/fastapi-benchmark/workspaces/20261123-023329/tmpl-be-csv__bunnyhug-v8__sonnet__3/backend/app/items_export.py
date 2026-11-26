import csv
import io
from collections.abc import Iterable

from app.models import Item

HEADER = ["id", "title", "description", "created_at"]
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def csv_safe(value: str) -> str:
    """Neutralise spreadsheet formula injection by prefixing a quote."""
    return "'" + value if value.startswith(_FORMULA_PREFIXES) else value


def items_to_csv(items: Iterable[Item]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(HEADER)
    for item in items:
        writer.writerow(
            [
                str(item.id),
                csv_safe(item.title),
                csv_safe(item.description or ""),
                item.created_at.isoformat() if item.created_at else "",
            ]
        )
    return buf.getvalue()
