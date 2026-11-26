import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows are skipped: rows with a missing/blank amount, a value
    that isn't a finite number, or rows the CSV parser can't handle.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None:
            return total
        # Tolerate stray whitespace in header names.
        reader.fieldnames = [(n or "").strip() for n in reader.fieldnames]
        if "amount" not in reader.fieldnames:
            raise KeyError("'amount' column not found")
        while True:
            try:
                row = next(reader)
            except StopIteration:
                break
            except csv.Error:
                continue  # unparseable row; skip it
            raw = row.get("amount")
            if raw is None:  # short row, field absent
                continue
            try:
                value = float(raw.strip())
            except ValueError:
                continue
            if not math.isfinite(value):
                continue
            total += value
    return total
