import csv
import math


def parse_number(raw):
    """Return raw as a finite float, or None if it isn't one.

    Tolerates surrounding whitespace and thousands separators ("1,234.50").
    """
    if not isinstance(raw, str):
        return None
    text = raw.strip().replace(",", "")
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_column(rows, column):
    """Sum `column` across an iterable of dict-like rows, skipping malformed ones.

    A row is malformed if the column is missing (short row), or its value is
    not a finite number. Extra fields (csv's restkey, a list) are ignored.
    """
    total = 0.0
    for row in rows:
        value = parse_number(row.get(column))
        if value is not None:
            total += value
    return total


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing or non-numeric amount) are skipped.
    """
    # utf-8-sig strips a BOM; errors="replace" keeps bad bytes from aborting the read.
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        return sum_column(csv.DictReader(f), "amount")
