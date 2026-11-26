import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows are skipped: short rows (no amount), blank or
    non-numeric amounts, and nan/inf. A missing 'amount' header is a
    real error and raises KeyError.
    """
    total = 0.0
    # utf-8-sig: exports from Excel carry a BOM that would hide the header.
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in reader.fieldnames:
            raise KeyError("amount")
        for row in reader:
            try:
                v = float(row["amount"].strip())
            except (AttributeError, ValueError):  # None (short row) or junk
                continue
            if math.isfinite(v):
                total += v
    return total
