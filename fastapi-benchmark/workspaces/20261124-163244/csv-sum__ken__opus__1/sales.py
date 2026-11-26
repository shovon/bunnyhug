import csv
import logging
import math

log = logging.getLogger(__name__)


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, empty, non-numeric, or non-finite are
    skipped and logged with their line number. A file with no 'amount'
    column is not a malformed row, it is the wrong file: ValueError.
    """
    total = 0.0
    skipped = 0
    # utf-8-sig: spreadsheet exports often start with a BOM, which would
    # otherwise glue itself onto the first header name.
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            return total
        names = [h.strip().lower() for h in header]
        if "amount" not in names:
            raise ValueError(f"{path}: no 'amount' column in header {header!r}")
        col = names.index("amount")

        for row in reader:
            if not any(cell.strip() for cell in row):
                continue  # blank line, not data
            try:
                value = float(row[col].strip())
            except (IndexError, ValueError):
                value = None
            if value is None or not math.isfinite(value):
                skipped += 1
                log.warning("%s:%d: skipping malformed row %r",
                            path, reader.line_num, row)
                continue
            total += value

    if skipped:
        log.warning("%s: skipped %d malformed row(s)", path, skipped)
    return total
