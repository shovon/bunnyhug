import csv
import math
from typing import Optional


def parse_amount(raw: Optional[str]) -> Optional[float]:
    """Rule: an amount is a finite number; anything else (missing, blank, junk, nan/inf) is malformed -> None."""
    if raw is None:
        return None
    try:
        value = float(raw.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, blank or non-numeric are skipped.
    Raises ValueError if the file has no 'amount' column.
    """
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in reader.fieldnames:
            raise ValueError("CSV has no 'amount' column")
        total = 0.0
        for row in reader:
            amount = parse_amount(row.get("amount"))
            if amount is not None:
                total += amount
        return total
