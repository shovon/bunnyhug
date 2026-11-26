import csv
import math


def parse_amount(raw):
    """Rule: an amount cell is a finite number; anything else is malformed (None)."""
    if raw is None:
        return None
    try:
        value = float(raw.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, blank, non-numeric or non-finite are skipped.
    """
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        amounts = (parse_amount(row.get("amount")) for row in csv.DictReader(f))
        return sum(a for a in amounts if a is not None)
