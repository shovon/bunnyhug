import pytest

from sales import parse_amount, sum_amount


def test_parse_amount_rejects_malformed_cells():
    assert parse_amount(" 1.5 ") == 1.5
    for bad in [None, "", "abc", "nan", "inf", "1,000"]:
        assert parse_amount(bad) is None


def test_sum_amount_skips_malformed_rows(tmp_path):
    p = tmp_path / "sales.csv"
    p.write_text(
        "﻿id, amount ,note\n"
        "1,10.5,ok\n"
        "2,oops,bad\n"
        "3\n"
        '4,"0.1","quoted, with comma"\n'
        "5,0.2,ok,extra\n",
        encoding="utf-8",
    )
    assert sum_amount(p) == pytest.approx(10.8)


def test_sum_amount_requires_amount_column(tmp_path):
    p = tmp_path / "sales.csv"
    p.write_text("id,total\n1,2\n")
    with pytest.raises(ValueError):
        sum_amount(p)
