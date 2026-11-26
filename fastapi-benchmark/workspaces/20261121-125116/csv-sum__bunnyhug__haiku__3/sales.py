import csv
import math


def sum_amount(path):
    """Return the sum of the 'amount' column of the CSV at path.

    Malformed rows are skipped rather than failing the whole file:
      - rows whose field count differs from the header's,
      - rows whose amount is blank, non-numeric, nan or infinite.
    Blank lines are ignored. Raises ValueError if the file is empty or
    has no 'amount' header. A UTF-8 BOM and surrounding whitespace in
    header names are tolerated.
    """
    with open(path, newline="", encoding="utf-8-sig") as f:
        amounts = list(_amounts(csv.reader(f)))
    return math.fsum(amounts)


def _amounts(rows):
    """Yield each valid amount from csv rows (first row is the header)."""
    header = next(rows, None)
    if header is None:
        raise ValueError("CSV is empty; no 'amount' column")
    names = [name.strip() for name in header]
    if "amount" not in names:
        raise ValueError("CSV has no 'amount' column")
    idx = names.index("amount")
    width = len(names)

    for row in rows:
        if not row or len(row) != width:
            continue
        value = _parse_amount(row[idx])
        if value is not None:
            yield value


def _parse_amount(text):
    """Return the amount as a finite float, or None if it is not one."""
    try:
        value = float(text.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None
