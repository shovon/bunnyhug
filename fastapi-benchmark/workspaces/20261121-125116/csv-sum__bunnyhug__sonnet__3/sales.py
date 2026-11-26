import csv
import math


def parse_amount(raw):
    """Return raw as a finite float, or None if it is missing/malformed.

    Tolerates surrounding whitespace, thousands separators and a leading
    currency symbol; accounting-style parentheses denote negatives.
    """
    if raw is None:
        return None
    text = raw.strip()
    negative = text.startswith("(") and text.endswith(")")
    if negative:
        text = text[1:-1]
    text = text.replace(",", "").lstrip("$€£").strip()
    try:
        value = float(text)
    except ValueError:
        return None
    if not math.isfinite(value):
        return None
    return -value if negative else value


def sum_column(rows, column):
    """Sum the parseable values of `column` over an iterable of dict rows.

    Rows where the column is absent or unparseable are skipped.
    """
    return sum(v for v in (parse_amount(r.get(column)) for r in rows) if v is not None)


def _tolerant_rows(reader):
    """Yield rows from a csv reader, skipping rows the parser rejects."""
    while True:
        try:
            yield next(reader)
        except StopIteration:
            return
        except csv.Error:
            continue


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (short rows, blank/non-numeric amounts, unparseable lines)
    are skipped. Raises ValueError if there is no 'amount' column.
    """
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.DictReader(f)
        try:
            fields = reader.fieldnames or []
        except csv.Error:
            fields = []
        names = {name.strip().lower(): name for name in fields if name is not None}
        if "amount" not in names:
            raise ValueError("CSV has no 'amount' column")
        column = names["amount"]
        return sum_column(_tolerant_rows(reader), column)
