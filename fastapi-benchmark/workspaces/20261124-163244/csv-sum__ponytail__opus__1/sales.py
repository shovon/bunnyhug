import csv
from decimal import Decimal, InvalidOperation


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, blank, non-numeric or non-finite are skipped.
    """
    total = Decimal(0)
    # utf-8-sig: spreadsheet exports often start with a BOM that would corrupt the header name
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            try:
                value = Decimal((row.get("amount") or "").strip())
            except InvalidOperation:
                continue
            if value.is_finite():
                total += value
    # Decimal sum avoids float drift across many rows; float keeps the return type simple for callers
    return float(total)
