import csv
import math


def _parse_amount(raw):
    """Return the amount as a finite float, or None if the value is malformed."""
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

    Real-world exports often contain malformed rows, so rows are handled
    leniently: a row whose 'amount' cell is missing, blank, non-numeric, or
    non-finite (NaN/inf) is skipped rather than failing the whole sum. Short
    rows (fewer cells than the header) are treated the same way.

    Raises ValueError if the file has no header row or no 'amount' column.
    """
    # utf-8-sig strips a leading BOM that Excel-exported CSVs often include,
    # which would otherwise corrupt the first header name.
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        try:
            header = next(reader)
        except StopIteration:
            raise ValueError(f"{path}: CSV has no header row")

        names = [h.strip() for h in header]
        if "amount" not in names:
            raise ValueError(f"{path}: CSV has no 'amount' column")
        idx = names.index("amount")

        total = 0.0
        for row in reader:
            if idx >= len(row):
                continue  # short or blank row
            value = _parse_amount(row[idx])
            if value is not None:
                total += value
    return total
