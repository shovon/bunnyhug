from decimal import Decimal

import pytest

from sales import parse_amount, sum_amount


def test_parse_amount_rejects_non_finite_and_garbage():
    assert parse_amount(" 1.10 ") == Decimal("1.10")
    for bad in [None, "", "abc", "NaN", "Infinity", "1,000"]:
        assert parse_amount(bad) is None


def test_sum_amount_skips_malformed_rows(tmp_path):
    p = tmp_path / "sales.csv"
    p.write_text(
        "﻿id, amount ,note\n"
        "1,10.10,ok\n"
        "2,,empty\n"
        "3,abc,text\n"
        "4\n"
        "5,1,extra,field\n"
        "\n"
        '6,0.20,"quoted, comma"\n',
        encoding="utf-8",
    )
    assert sum_amount(p) == Decimal("10.30")


def test_sum_amount_requires_amount_column(tmp_path):
    p = tmp_path / "sales.csv"
    p.write_text("id,total\n1,5\n")
    with pytest.raises(ValueError):
        sum_amount(p)
