import csv
from decimal import Decimal, InvalidOperation


def _parse_amount(raw):
    """Return the amount as a finite Decimal, or None if the cell is malformed."""
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None
    try:
        value = Decimal(text)
    except InvalidOperation:
        return None
    if not value.is_finite():
        return None
    return value


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Real-world exports contain malformed rows, so rows whose 'amount' cell is
    missing, blank, non-numeric, or non-finite (NaN/Infinity) are skipped rather
    than failing the whole sum. Rows with too few fields are treated the same way.

    Summation uses Decimal to avoid accumulating float rounding error; the
    result is returned as a float. A missing 'amount' header raises ValueError.
    """
    total = Decimal(0)
    with open(path, newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None or "amount" not in [
            name.strip() for name in reader.fieldnames
        ]:
            raise ValueError(f"CSV at {path!r} has no 'amount' column")
        reader.fieldnames = [name.strip() for name in reader.fieldnames]
        for row in reader:
            value = _parse_amount(row.get("amount"))
            if value is not None:
                total += value
    return float(total)
