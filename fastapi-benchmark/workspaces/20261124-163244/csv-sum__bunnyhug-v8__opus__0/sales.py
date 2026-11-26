import csv
import logging
import math
from typing import Optional

log = logging.getLogger(__name__)


def parse_amount(raw: Optional[str]) -> Optional[float]:
    """Parse one 'amount' cell. Returns None if the cell is missing, blank, non-numeric or non-finite."""
    if raw is None:
        return None
    try:
        value = float(raw.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def sum_amount(path) -> float:
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing or unparseable are skipped and logged with their
    line number. A file with no 'amount' column at all raises ValueError.
    """
    # utf-8-sig: spreadsheet exports often start with a BOM, which would corrupt the first header.
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        headers = [h.strip() for h in (reader.fieldnames or [])]
        if "amount" not in headers:
            raise ValueError(f"{path}: no 'amount' column (found {headers})")
        reader.fieldnames = headers

        amounts = []
        skipped = []
        for row in reader:
            value = parse_amount(row.get("amount"))
            if value is None:
                skipped.append(reader.line_num)
            else:
                amounts.append(value)

    if skipped:
        log.warning("%s: skipped %d malformed row(s) at line(s) %s", path, len(skipped), skipped)
    return math.fsum(amounts)
