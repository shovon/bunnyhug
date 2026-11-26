import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Real-world exports contain malformed rows, so rows whose 'amount' is
    missing, blank, non-numeric, or non-finite (NaN/inf) are skipped rather
    than aborting the whole sum. Short rows (fewer fields than the header)
    are handled the same way.

    Raises ValueError if the file has no 'amount' column in its header.
    Returns 0.0 for an empty file or one with no valid amounts.
    """
    values = []
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None:
            return 0.0
        fieldnames = [name.strip() for name in reader.fieldnames]
        if "amount" not in fieldnames:
            raise ValueError(f"CSV has no 'amount' column: {path}")
        reader.fieldnames = fieldnames

        for row in reader:
            raw = row.get("amount")
            if raw is None:
                continue
            try:
                value = float(raw.strip())
            except (AttributeError, ValueError):
                continue
            if math.isfinite(value):
                values.append(value)

    return math.fsum(values)
