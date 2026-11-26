from sales import sum_amount


def test_skips_malformed_rows(tmp_path):
    p = tmp_path / "s.csv"
    p.write_text(
        "﻿id,amount,note\n"
        "1,10.5,ok\n"
        "2,abc,bad\n"
        "3,,empty\n"
        "4\n"
        "5, 4.5 ,spaces\n"
        "6,nan,nan\n"
        "7,5,extra,cols\n",
        encoding="utf-8",
    )
    assert sum_amount(p) == 20.0
