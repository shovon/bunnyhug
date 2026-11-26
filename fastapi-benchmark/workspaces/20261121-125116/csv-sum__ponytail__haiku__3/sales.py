import csv
from decimal import Decimal, InvalidOperation


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column as a Decimal.

    Rows whose amount is missing, non-numeric, or non-finite are skipped.
    """
    total = Decimal(0)
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            try:
                value = Decimal(row["amount"])
            except (InvalidOperation, TypeError):  # TypeError: short row gives None
                continue
            if value.is_finite():
                total += value
    return total
