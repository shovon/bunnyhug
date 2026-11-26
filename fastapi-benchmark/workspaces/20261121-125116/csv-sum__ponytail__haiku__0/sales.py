import csv
import warnings
from decimal import Decimal, InvalidOperation


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows with a missing or non-numeric amount are skipped with a warning.
    """
    with open(path, newline="", encoding="utf-8-sig") as f:  # utf-8-sig: strip Excel's BOM
        reader = csv.DictReader(f)
        if "amount" not in (reader.fieldnames or []):
            raise ValueError(f"{path}: no 'amount' column")
        total = Decimal(0)  # Decimal, not float: money must not drift
        skipped = 0
        for row in reader:
            try:
                value = Decimal(row["amount"])
                if not value.is_finite():
                    raise InvalidOperation
            except (InvalidOperation, TypeError):  # TypeError: short row gives None
                skipped += 1
                continue
            total += value
    if skipped:
        warnings.warn(f"{path}: skipped {skipped} row(s) with a malformed 'amount'")
    return float(total)
