import csv
import math


def _parse_amount(raw):
    """Return a finite float for a raw cell, or None if it is unusable."""
    if not isinstance(raw, str):  # missing cell (short row) or extra-field list
        return None
    text = raw.strip().replace(",", "").replace("$", "")
    if text.startswith("(") and text.endswith(")"):  # accounting negative
        text = "-" + text[1:-1]
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (blank, too short to contain the amount, or with a
    missing/non-numeric/non-finite amount) are skipped rather than raising.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            return total
        names = [h.strip().lower() for h in header]
        if "amount" not in names:
            raise ValueError("CSV has no 'amount' column")
        idx = names.index("amount")
        for row in reader:
            if idx >= len(row):
                continue
            value = _parse_amount(row[idx])
            if value is not None:
                total += value
    return total
