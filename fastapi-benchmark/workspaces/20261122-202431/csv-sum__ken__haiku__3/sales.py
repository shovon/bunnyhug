import csv
import math


def sum_amount(path):
    """Read the CSV at path and return the sum of its 'amount' column.

    Rows whose amount is missing, blank, non-numeric, or non-finite are skipped.
    Raises ValueError if the file has no 'amount' header.
    """
    amounts = []
    # utf-8-sig drops a BOM, which would otherwise hide the header as '﻿amount'.
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if "amount" not in (reader.fieldnames or []):
            raise ValueError(f"{path}: no 'amount' column")
        for row in reader:
            try:
                value = float(row["amount"])  # short rows give None -> TypeError
            except (TypeError, ValueError):
                continue
            if math.isfinite(value):
                amounts.append(value)
    return math.fsum(amounts)
