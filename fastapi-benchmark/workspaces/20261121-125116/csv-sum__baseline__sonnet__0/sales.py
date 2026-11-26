import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Malformed rows are skipped: rows with a missing/blank/non-numeric
    amount (including NaN/inf) and rows too short to contain the column.
    Header names are matched case-insensitively with whitespace stripped,
    and a UTF-8 BOM is tolerated. Thousands separators ("1,234.50") are
    accepted. Returns 0.0 if there is no 'amount' column or no valid rows.
    """
    total = 0.0
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        idx = None
        for header in reader:
            if not header:
                continue  # skip leading blank lines
            names = [h.strip().lower() for h in header]
            if "amount" in names:
                idx = names.index("amount")
            break
        if idx is None:
            return total

        try:
            for row in reader:
                if idx >= len(row):
                    continue
                raw = row[idx].strip().replace(",", "")
                if not raw:
                    continue
                try:
                    value = float(raw)
                except ValueError:
                    continue
                if math.isfinite(value):
                    total += value
        except csv.Error:
            # Unparseable remainder of the file (e.g. NUL bytes, bad quoting
            # limits); keep what was summed so far.
            pass
    return total
