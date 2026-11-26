import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, non-numeric, or non-finite are skipped.
    """
    total = 0.0
    # utf-8-sig strips a BOM so the 'amount' header still matches.
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            try:
                value = float(row["amount"])
            except (KeyError, TypeError, ValueError):
                continue
            if math.isfinite(value):
                total += value
    return total
