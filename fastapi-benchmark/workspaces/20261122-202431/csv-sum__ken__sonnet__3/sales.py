import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows are skipped: short rows, blank or non-numeric amounts,
    and nan/inf. Header names are matched after stripping whitespace.
    """
    total = 0.0
    # utf-8-sig eats a BOM; errors="replace" keeps a stray bad byte from killing the file.
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            return total
        try:
            col = [h.strip() for h in header].index("amount")
        except ValueError:
            raise ValueError("no 'amount' column in %s" % path)
        for row in reader:
            if col >= len(row):
                continue
            try:
                v = float(row[col].strip())
            except ValueError:
                continue
            if math.isfinite(v):
                total += v
    return total
