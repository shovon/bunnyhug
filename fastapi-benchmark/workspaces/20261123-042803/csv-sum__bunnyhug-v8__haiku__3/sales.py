import csv
import math


def _parse_amount(raw):
    """Return the amount as a finite float, or None if the cell is malformed."""
    if raw is None:
        return None
    try:
        value = float(raw.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Real-world exports contain malformed rows, so rows whose 'amount' cell is
    missing, blank, non-numeric, or non-finite are skipped rather than failing
    the whole file. A missing 'amount' header raises KeyError.
    """
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        reader.fieldnames = [name.strip() for name in reader.fieldnames or []]
        if "amount" not in reader.fieldnames:
            raise KeyError("amount")
        amounts = (_parse_amount(row.get("amount")) for row in reader)
        return math.fsum(a for a in amounts if a is not None)
