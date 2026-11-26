import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing, blank, non-numeric or non-finite amount) are skipped.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            try:
                value = float(row["amount"])
            except (KeyError, TypeError, ValueError):
                continue  # short row (None), blank or non-numeric text
            if math.isfinite(value):  # float() accepts "nan"/"inf"
                total += value
    return total
