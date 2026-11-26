import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows are skipped: a missing/short row, or an amount that is
    blank, non-numeric, or not finite (nan/inf). Thousands commas, a leading
    '$' and surrounding whitespace are tolerated.
    """
    total = 0.0
    # utf-8-sig eats an Excel BOM; errors=replace keeps one bad byte from killing the file.
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            raw = row.get("amount")
            if raw is None:  # short row: no amount field
                continue
            try:
                v = float(raw.strip().lstrip("$").replace(",", ""))
            except ValueError:
                continue
            if math.isfinite(v):
                total += v
    return total
