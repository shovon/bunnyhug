import csv
import logging
from decimal import Decimal, InvalidOperation

logger = logging.getLogger(__name__)


def _parse_amount(raw):
    """Parse an amount cell into a Decimal, or return None if it's unusable.

    Tolerates surrounding whitespace, a leading currency symbol, thousands
    separators ("1,234.50") and accounting-style negatives ("(12.00)").
    """
    if raw is None:
        return None
    s = raw.strip()
    if not s:
        return None

    negative = False
    if s.startswith("(") and s.endswith(")"):
        negative = True
        s = s[1:-1].strip()

    if s.startswith("-"):
        negative = not negative
        s = s[1:].strip()
    elif s.startswith("+"):
        s = s[1:].strip()

    s = s.lstrip("$€£¥").strip().replace(",", "")

    try:
        value = Decimal(s)
    except InvalidOperation:
        return None
    if not value.is_finite():
        return None
    return -value if negative else value


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing/empty/non-numeric amount, short rows) are skipped
    and logged rather than aborting the whole sum. Raises ValueError if the
    file has no 'amount' column at all.
    """
    total = Decimal(0)
    skipped = 0

    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)

        header = None
        for row in reader:
            if any(cell.strip() for cell in row):
                header = row
                break
        if header is None:
            return 0.0

        normalized = [h.strip().lower() for h in header]
        if "amount" not in normalized:
            raise ValueError(f"{path}: no 'amount' column in header {header!r}")
        idx = normalized.index("amount")

        for row in reader:
            if not any(cell.strip() for cell in row):
                continue  # blank line
            value = _parse_amount(row[idx]) if idx < len(row) else None
            if value is None:
                skipped += 1
                logger.warning(
                    "%s:%d: skipping malformed row %r", path, reader.line_num, row
                )
                continue
            total += value

    if skipped:
        logger.info("%s: skipped %d malformed row(s)", path, skipped)
    return float(total)
