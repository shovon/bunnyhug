import csv
import io
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _sanitize_cell(value: Any) -> Any:
    """Neutralise spreadsheet formula injection; pass non-strings through."""
    if value is None:
        return ""
    if isinstance(value, str) and value.startswith(_FORMULA_PREFIXES):
        return "'" + value
    return value


def rows_to_csv(columns: Sequence[str], rows: Iterable[Mapping[str, Any]]) -> str:
    """Serialize mappings to CSV text, emitting only `columns` in order.

    Extra keys in rows are ignored; missing keys become empty cells.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(columns)
    for row in rows:
        writer.writerow([_sanitize_cell(row.get(column)) for column in columns])
    return buffer.getvalue()
