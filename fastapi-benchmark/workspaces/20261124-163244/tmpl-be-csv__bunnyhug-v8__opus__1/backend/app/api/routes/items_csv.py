import csv
import io
from collections.abc import Iterable

from app.models import ItemPublic

CSV_HEADER = ("id", "title", "description", "created_at")

# Leading characters that spreadsheet apps interpret as a formula.
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def neutralize_formula(value: str) -> str:
    """Prefix user text so spreadsheets treat it as a literal (CSV injection)."""
    return "'" + value if value.startswith(_FORMULA_PREFIXES) else value


def items_to_csv(items: Iterable[ItemPublic]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(CSV_HEADER)
    for item in items:
        writer.writerow(
            (
                str(item.id),
                neutralize_formula(item.title),
                neutralize_formula(item.description or ""),
                item.created_at.isoformat() if item.created_at else "",
            )
        )
    return buffer.getvalue()
