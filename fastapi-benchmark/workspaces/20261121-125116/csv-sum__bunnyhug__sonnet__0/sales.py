import csv
import math


def parse_amount(raw):
    """Return raw as a finite float, or None if it isn't a usable number."""
    if raw is None or not isinstance(raw, str):
        return None
    text = raw.strip().replace(",", "")
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_column(rows, column):
    """Sum the numeric values of `column` across dict-like rows.

    Rows where the column is missing, empty or non-numeric are skipped.
    """
    values = (parse_amount(row.get(column)) for row in rows)
    return math.fsum(v for v in values if v is not None)


def read_rows(path):
    """Yield rows as dicts with whitespace-stripped header names."""
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            return
        names = [name.strip() for name in header]
        for record in reader:
            # Short rows simply lack the trailing keys; extra cells are ignored.
            yield dict(zip(names, record))


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing, blank or non-numeric amount) are skipped.
    """
    return sum_column(read_rows(path), "amount")
