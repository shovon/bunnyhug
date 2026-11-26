import csv
import io
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

# Spreadsheet apps interpret cells starting with these as formulas.
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _cell(value: Any) -> str:
    if value is None:
        return ""
    text = str(value)
    if text.startswith(_FORMULA_PREFIXES):
        return "'" + text
    return text


def rows_to_csv(columns: Sequence[str], rows: Iterable[Mapping[str, Any]]) -> str:
    """Serialize mappings to CSV text, keeping only `columns`, in that order.

    Missing keys become empty cells; None becomes an empty cell. Text cells that
    could be evaluated as spreadsheet formulas are neutralised.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow(columns)
    for row in rows:
        writer.writerow([_cell(row.get(column)) for column in columns])
    return buffer.getvalue()
