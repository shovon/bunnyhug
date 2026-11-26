import csv
import math


def _parse_amount(raw):
    """Return the amount as a finite float, or None if the value is unusable."""
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    if not math.isfinite(value):
        return None
    return value


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    The file must have a header row containing an 'amount' column; otherwise
    ValueError is raised. Malformed data rows are skipped rather than failing
    the whole sum: rows with a missing, blank, non-numeric, or non-finite
    (NaN/inf) amount, and rows that are too short to contain the column.
    """
    # utf-8-sig tolerates a leading BOM, which spreadsheet exports often add.
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in reader.fieldnames:
            raise ValueError(f"{path}: no 'amount' column in header")

        values = []
        for row in reader:
            value = _parse_amount(row.get("amount"))
            if value is not None:
                values.append(value)

    return math.fsum(values)
