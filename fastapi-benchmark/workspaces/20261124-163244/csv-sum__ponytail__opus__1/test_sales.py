from sales import sum_amount


def test_skips_malformed_rows(tmp_path):
    p = tmp_path / "sales.csv"
    p.write_text(
        "﻿id,amount\n"
        "1,10.10\n"
        "2,abc\n"
        "3,\n"
        "4\n"           # short row, no amount
        "5,NaN\n"
        "6, 0.20 ,extra\n"
        "7,-0.30\n",
        encoding="utf-8",
    )
    assert sum_amount(p) == 10.0
