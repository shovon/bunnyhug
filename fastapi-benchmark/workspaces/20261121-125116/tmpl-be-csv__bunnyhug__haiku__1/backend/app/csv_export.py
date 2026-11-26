"""
Generic CSV helpers. No domain knowledge lives here.
"""

import csv
import io
from collections.abc import Iterable, Sequence

# Characters that spreadsheet applications may interpret as the start of a formula.
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def neutralize_formula(value: str) -> str:
    """
    Prefix values that spreadsheets would evaluate as formulas (CSV injection).
    """
    if value.startswith(_FORMULA_PREFIXES):
        return "'" + value
    return value


def to_csv(columns: Sequence[str], rows: Iterable[Sequence[str]]) -> str:
    """
    Render a header row followed by data rows as RFC 4180 CSV text.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(columns)
    writer.writerows(rows)
    return buffer.getvalue()
