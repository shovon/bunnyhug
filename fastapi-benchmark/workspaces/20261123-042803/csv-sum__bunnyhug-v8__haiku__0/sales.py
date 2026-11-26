import csv
import math


def parse_amount(raw):
    """Parse one raw 'amount' cell. Return a finite float, or None if malformed."""
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    if not math.isfinite(value):
        return None
    return value


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose 'amount' cell is missing or not a finite number are skipped.
    """
    total = []
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            value = parse_amount(row.get("amount"))
            if value is not None:
                total.append(value)
    return math.fsum(total)
