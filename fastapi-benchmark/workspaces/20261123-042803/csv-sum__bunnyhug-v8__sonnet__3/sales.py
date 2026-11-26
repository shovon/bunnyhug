import csv
import math
from typing import Optional


def parse_amount(text: Optional[str]) -> Optional[float]:
    """The one rule for what counts as a valid amount cell.

    Returns None for missing, blank, non-numeric, or non-finite values.
    """
    if text is None:
        return None
    try:
        value = float(text.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path: str) -> float:
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (short rows, blank or non-numeric amounts) are skipped.
    """
    total = 0.0
    # utf-8-sig tolerates a BOM; errors="replace" keeps stray bytes from aborting the read.
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            value = row.get("amount")
            # Rows longer than the header put extras in a list under None; a
            # short row yields None for the missing column.
            amount = parse_amount(value if isinstance(value, str) else None)
            if amount is not None:
                total += amount
    return total
