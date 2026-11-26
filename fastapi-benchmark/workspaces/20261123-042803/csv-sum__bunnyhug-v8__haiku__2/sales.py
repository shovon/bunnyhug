import csv
import math


def _parse_amount(raw):
    """Return the amount as a finite float, or None if the cell is malformed."""
    if raw is None:
        return None
    try:
        value = float(raw)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose 'amount' cell is missing, empty, non-numeric, or non-finite
    are skipped. A missing 'amount' header is an error.
    """
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in [
            name.strip() for name in reader.fieldnames
        ]:
            raise ValueError(f"{path}: no 'amount' column in header")
        reader.fieldnames = [name.strip() for name in reader.fieldnames]
        amounts = (_parse_amount(row.get("amount")) for row in reader)
        return math.fsum(a for a in amounts if a is not None)
