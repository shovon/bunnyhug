import csv
import math
from typing import Optional


def parse_amount(raw: Optional[str]) -> Optional[float]:
    """Rule: an amount is a finite number, optionally padded with whitespace.

    Returns None for malformed values (missing, empty, non-numeric, nan/inf).
    """
    if raw is None:
        return None
    try:
        value = float(raw.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (short rows, blank or non-numeric amounts) are skipped.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            # Short rows yield None; overlong rows put extras under key None.
            amount = parse_amount(row.get("amount"))
            if amount is not None:
                total += amount
    return total
