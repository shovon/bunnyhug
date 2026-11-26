import csv
from decimal import Decimal, InvalidOperation


def _parse_amount(raw):
    """Parse one cell into a finite Decimal, or return None if unusable."""
    if raw is None or isinstance(raw, list):  # missing cell / overflow cells
        return None
    text = raw.strip().replace(",", "").replace("$", "")
    if text.startswith("(") and text.endswith(")"):  # accounting negative
        text = "-" + text[1:-1].strip()
    if not text:
        return None
    try:
        value = Decimal(text)
    except InvalidOperation:
        return None
    return value if value.is_finite() else None


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing or blank amount, non-numeric values, NaN/inf,
    rows too short to contain the column) are skipped rather than raising.
    The header match ignores case and surrounding whitespace, and a UTF-8
    BOM is tolerated.
    """
    total = Decimal(0)
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        idx = None
        for row in reader:
            if idx is None:
                # First non-empty row is the header.
                if not row:
                    continue
                names = [c.strip().lower() for c in row]
                if "amount" not in names:
                    raise ValueError("CSV has no 'amount' column")
                idx = names.index("amount")
                continue
            if idx >= len(row):
                continue
            value = _parse_amount(row[idx])
            if value is not None:
                total += value
    if total == total.to_integral_value():
        return int(total)
    return float(total)
