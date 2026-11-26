import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing, blank, non-numeric or non-finite amount) are skipped.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            try:
                value = float(row["amount"])
            except (KeyError, TypeError, ValueError):  # TypeError: short row -> None
                continue
            if math.isfinite(value):
                total += value
    return total


if __name__ == "__main__":
    import os
    import tempfile

    with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as t:
        t.write("id,amount\n1,10.5\n2,abc\n3\n4,\n5,nan\n6, 2 \n7,1,extra\n")
    assert sum_amount(t.name) == 13.5 + 1
    os.unlink(t.name)
