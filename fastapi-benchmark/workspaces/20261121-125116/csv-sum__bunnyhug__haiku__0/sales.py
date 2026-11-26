import csv
import math


def _parse_amount(raw):
    """Return the amount as a finite float, or None if the cell is malformed."""
    if raw is None:
        return None  # short row: the column is missing entirely
    text = raw.strip()
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    if not math.isfinite(value):
        return None  # reject 'nan', 'inf', etc.
    return value


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing, blank, or non-numeric amount cells) are skipped.
    Raises ValueError if the header has no 'amount' column. An empty file
    (no header at all) sums to 0.0.
    """
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None:
            return 0.0
        reader.fieldnames = [name.strip() for name in reader.fieldnames]
        if "amount" not in reader.fieldnames:
            raise ValueError(f"{path}: no 'amount' column in header")
        amounts = (_parse_amount(row.get("amount")) for row in reader)
        return math.fsum(a for a in amounts if a is not None)
