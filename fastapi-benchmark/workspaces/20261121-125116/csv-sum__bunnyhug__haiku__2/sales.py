import csv
import math


def _parse_amount(raw):
    """Return the float value of a raw amount cell, or None if it is unusable."""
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

    Real-world exports contain malformed rows, so rows whose 'amount' cell is
    missing, blank, non-numeric, or non-finite are skipped rather than failing
    the whole sum. A missing 'amount' header is a caller error and raises
    ValueError.
    """
    # utf-8-sig tolerates a leading BOM, which Excel-style exports often add.
    with open(path, newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None or "amount" not in [
            name.strip() for name in reader.fieldnames
        ]:
            raise ValueError(f"CSV at {path!r} has no 'amount' column")
        # Normalise header whitespace so ' amount' still matches.
        reader.fieldnames = [name.strip() for name in reader.fieldnames]
        values = (_parse_amount(row.get("amount")) for row in reader)
        return math.fsum(v for v in values if v is not None)
