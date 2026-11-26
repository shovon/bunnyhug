import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (short rows, blank/non-numeric/non-finite amount) are
    skipped. A file with no 'amount' header raises ValueError: that is a
    wrong file, not a bad row.
    """
    total = 0.0
    # utf-8-sig drops an Excel BOM; errors="replace" keeps bad bytes from killing the run.
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in reader.fieldnames:
            raise ValueError("no 'amount' column in %s" % path)
        while True:
            try:
                row = next(reader)
            except StopIteration:
                break
            except csv.Error:
                continue  # unparseable line (e.g. NUL byte); skip it
            raw = row.get("amount")
            if raw is None:  # short row
                continue
            try:
                v = float(raw.strip())
            except ValueError:
                continue
            if math.isfinite(v):
                total += v
    return total
