import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing/blank/non-numeric/non-finite amount) are skipped.
    """
    total = 0.0
    # utf-8-sig strips an Excel BOM that would otherwise rename the first header
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            try:
                value = float(row["amount"])
            except (KeyError, TypeError, ValueError):
                continue  # short row (None), missing column, or junk text
            if math.isfinite(value):
                total += value
    return total
