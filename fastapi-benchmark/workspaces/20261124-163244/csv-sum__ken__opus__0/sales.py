import csv
import logging
import math

log = logging.getLogger(__name__)


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows are skipped and counted in a warning: wrong field count
    (a stray comma shifts columns, so 'amount' can't be trusted), or an
    amount that is empty, non-numeric, or non-finite.
    A file with no 'amount' header is not a malformed row; it raises.
    """
    total = 0.0
    skipped = 0
    # utf-8-sig: spreadsheet exports often start with a BOM, which would
    # otherwise glue itself onto the first header name.
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = csv.reader(f)
        header = next(rows, None)
        if header is None:
            return 0.0
        header = [h.strip() for h in header]
        if "amount" not in header:
            raise ValueError(f"{path}: no 'amount' column in header {header}")
        col = header.index("amount")
        for row in rows:
            if not row:
                continue  # blank line, not data
            if len(row) != len(header):
                skipped += 1
                continue
            try:
                v = float(row[col].strip())
            except ValueError:
                skipped += 1
                continue
            if not math.isfinite(v):
                skipped += 1
                continue
            total += v
    if skipped:
        log.warning("%s: skipped %d malformed row(s)", path, skipped)
    return total
