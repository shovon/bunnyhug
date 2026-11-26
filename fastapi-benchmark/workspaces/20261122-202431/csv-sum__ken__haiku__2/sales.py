import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, blank, or not a finite number are skipped.
    Raises ValueError if the file has no 'amount' header.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in reader.fieldnames:
            raise ValueError(f"{path}: no 'amount' column")
        for row in reader:
            try:
                value = float(row["amount"])  # short rows give None -> TypeError
            except (TypeError, ValueError):
                continue
            if math.isfinite(value):
                total += value
    return total
