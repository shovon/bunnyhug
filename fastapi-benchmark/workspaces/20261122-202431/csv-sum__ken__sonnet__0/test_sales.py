import os
import tempfile

from sales import sum_amount


def run(text):
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "x.csv")
        with open(p, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        return sum_amount(p)


def test_clean():
    assert run("id,amount\n1,1.5\n2,2.5\n") == 4.0


def test_malformed_rows_skipped():
    text = "id,amount\n1,10\n2\n3,abc\n4,\n5, 5 \n6,nan\n7,inf\n\n8,1,extra\n"
    assert run(text) == 16.0


def test_bom_and_column_order():
    assert run("﻿amount,id\n3,a\n4,b\n") == 7.0


def test_header_only():
    assert run("id,amount\n") == 0.0


def test_missing_column_or_empty_file():
    for text in ("id,price\n1,2\n", ""):
        try:
            run(text)
        except KeyError:
            continue
        raise AssertionError("expected KeyError")
