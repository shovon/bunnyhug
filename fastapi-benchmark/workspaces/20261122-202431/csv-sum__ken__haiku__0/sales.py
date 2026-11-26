import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing or not a finite number are skipped.
    Raises ValueError if the file has no 'amount' header.
    """
    total = 0.0
    # utf-8-sig drops a BOM from exports; replace keeps bad bytes from aborting the read.
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            return total
        names = [h.strip() for h in header]
        if "amount" not in names:
            raise ValueError(f"{path}: no 'amount' column")
        i = names.index("amount")
        for row in reader:
            if i >= len(row):
                continue
            try:
                value = float(row[i])
            except ValueError:
                continue
            if math.isfinite(value):
                total += value
    return total
