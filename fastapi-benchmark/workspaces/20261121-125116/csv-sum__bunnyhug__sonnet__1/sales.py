import csv
import math


def parse_amount(raw):
    """Return raw as a finite float, or None if it isn't a usable number."""
    if not isinstance(raw, str):
        return None
    text = raw.strip().replace(",", "").lstrip("$").strip()
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_column(rows, column):
    """Sum the numeric values of `column` across dict-like rows, skipping malformed ones."""
    total = 0.0
    for row in rows:
        value = parse_amount(row.get(column))
        if value is not None:
            total += value
    return total


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows with a missing, blank, or non-numeric amount are skipped.
    """
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            return 0.0
        names = [h.strip().lower() for h in header]
        if "amount" not in names:
            raise ValueError("CSV has no 'amount' column")
        index = names.index("amount")
        rows = (
            {"amount": r[index]} for r in reader if index < len(r)
        )
        return sum_column(rows, "amount")
