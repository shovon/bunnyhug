import csv
import math


def _parse_amount(text):
    """Return the amount as a float, or None if it is not a finite number."""
    if text is None:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows with a missing, empty, or non-numeric amount are skipped.
    utf-8-sig accepts a BOM, which spreadsheet exports often write.
    Raises ValueError if the file has no 'amount' header.
    """
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None or "amount" not in reader.fieldnames:
            raise ValueError(f"{path}: no 'amount' column")
        values = []
        for row in reader:
            value = _parse_amount(row.get("amount"))
            if value is not None:
                values.append(value)
    return math.fsum(values)
