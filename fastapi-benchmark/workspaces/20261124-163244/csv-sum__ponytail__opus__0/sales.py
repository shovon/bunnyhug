import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing, empty, or non-numeric amount) are skipped.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig") as f:  # utf-8-sig strips Excel's BOM
        for row in csv.DictReader(f):
            try:
                value = float((row.get("amount") or "").strip())
            except (ValueError, AttributeError):  # AttributeError: short row fills None via restval
                continue
            if math.isfinite(value):  # float() accepts "nan"/"inf"; they would poison the sum
                total += value
    return total
