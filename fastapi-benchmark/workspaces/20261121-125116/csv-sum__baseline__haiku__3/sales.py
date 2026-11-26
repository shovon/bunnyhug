import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Real-world exports sometimes contain malformed rows. A row is skipped
    (not counted) when it is too short to contain the 'amount' field, or when
    its amount is empty, not a number, or not finite (NaN/inf). A missing
    'amount' column in the header is still an error, since nothing can be
    summed without it.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        try:
            header = next(reader)
        except StopIteration:
            return 0.0

        names = [h.strip() for h in header]
        if "amount" not in names:
            raise KeyError("'amount' column not found in header")
        idx = names.index("amount")

        for row in reader:
            if idx >= len(row):
                continue
            try:
                value = float(row[idx].strip())
            except ValueError:
                continue
            if math.isfinite(value):
                total += value
    return total
