import csv
import io
from collections.abc import Iterable, Sequence

from app.models import ItemPublic

ITEM_CSV_COLUMNS: Sequence[str] = ("id", "title", "description", "owner_id", "created_at")


def items_to_csv(items: Iterable[ItemPublic]) -> str:
    """
    Render items as RFC 4180 CSV text with a header row.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(ITEM_CSV_COLUMNS)
    for item in items:
        writer.writerow(
            [
                str(item.id),
                item.title,
                item.description if item.description is not None else "",
                str(item.owner_id),
                item.created_at.isoformat() if item.created_at is not None else "",
            ]
        )
    return buffer.getvalue()
