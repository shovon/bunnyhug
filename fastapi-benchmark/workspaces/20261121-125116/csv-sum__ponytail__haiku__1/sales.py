import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, non-numeric, or not finite (nan/inf) are skipped.
    shortcut: malformed rows are dropped silently, not counted or reported; add a
    skipped-row count if exports are audited.
    """
    amounts = []
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            try:
                value = float(row.get("amount"))
            except (TypeError, ValueError):
                continue
            if math.isfinite(value):
                amounts.append(value)
    return math.fsum(amounts)
