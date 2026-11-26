import csv
import logging
from decimal import Decimal, InvalidOperation
from typing import Optional

log = logging.getLogger(__name__)

AMOUNT = "amount"


def parse_amount(raw: Optional[str]) -> Optional[Decimal]:
    """Parse one 'amount' cell. Returns None if the cell is not a finite number."""
    if raw is None:
        return None
    try:
        value = Decimal(raw.strip())
    except InvalidOperation:
        return None
    return value if value.is_finite() else None


def sum_amount(path) -> Decimal:
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows (wrong field count, missing or non-numeric amount) are
    skipped and logged with their line number. A file with no 'amount'
    column is an error, not an empty sum.
    """
    total = Decimal(0)
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        fields = [name.strip() for name in reader.fieldnames or []]
        if AMOUNT not in fields:
            raise ValueError(f"{path}: no '{AMOUNT}' column in header {fields!r}")
        reader.fieldnames = fields
        for row in reader:
            # Extra fields land under key None; missing ones are None-valued.
            amount = None if None in row else parse_amount(row[AMOUNT])
            if amount is None:
                log.warning("%s:%d: skipping malformed row %r", path, reader.line_num, row)
                continue
            total += amount
    return total
