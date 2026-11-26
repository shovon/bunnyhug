import csv
import logging
import math
import re

logger = logging.getLogger(__name__)

_CURRENCY_CHARS = re.compile(r"[$€£¥\s]")


def _parse_amount(raw):
    """Parse an amount string, returning a float or None if it isn't a valid number.

    Accepts surrounding whitespace, common currency symbols, thousands
    separators ("1,234.50") and accounting-style negatives ("(12.00)").
    """
    if raw is None:
        return None
    text = _CURRENCY_CHARS.sub("", raw)
    if not text:
        return None
    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative = True
        text = text[1:-1]
    text = text.replace(",", "")
    try:
        value = float(text)
    except ValueError:
        return None
    if not math.isfinite(value):
        return None
    return -value if negative else value


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (missing, empty or non-numeric amount, too few fields) are
    skipped and logged as warnings rather than aborting the whole sum.

    Raises ValueError if the file has no 'amount' column at all, since that
    means the file itself is not the expected format.
    """
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            return 0.0

        normalized = [h.strip().lower() for h in header]
        try:
            idx = normalized.index("amount")
        except ValueError:
            raise ValueError(f"{path}: no 'amount' column in header {header!r}") from None

        total = 0.0
        skipped = 0
        for row in reader:
            if not row or all(not cell.strip() for cell in row):
                continue  # blank line
            raw = row[idx] if idx < len(row) else None
            value = _parse_amount(raw)
            if value is None:
                skipped += 1
                logger.warning(
                    "%s line %d: skipping malformed row (amount=%r)",
                    path, reader.line_num, raw,
                )
                continue
            total += value

    if skipped:
        logger.warning("%s: skipped %d malformed row(s)", path, skipped)
    return total
