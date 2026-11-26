import csv
import math


def parse_amount(raw):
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

    Rows whose 'amount' cell is missing or not a finite number are skipped.
    Raises ValueError if the file has no 'amount' header.
    """
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in reader.fieldnames:
            raise ValueError(f"{path}: no 'amount' column")
        amounts = (parse_amount(row.get("amount")) for row in reader)
        return math.fsum(a for a in amounts if a is not None)
