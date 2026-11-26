import os
import tempfile

import pytest

from sales import sum_amount


def write(text, encoding="utf-8"):
    fd, p = tempfile.mkstemp(suffix=".csv")
    with os.fdopen(fd, "w", encoding=encoding, newline="") as f:
        f.write(text)
    return p


def test_clean():
    assert sum_amount(write("id,amount\n1,10.5\n2,4.5\n")) == pytest.approx(15.0)


def test_malformed_rows_skipped():
    p = write(
        "id,amount,note\n"
        "1,10,ok\n"
        "2,,empty\n"
        "3,abc,junk\n"
        "4,5,too,many\n"
        "5\n"
        "\n"
        "6,nan,bad\n"
        '7," 2.5 ",spaces\n'
    )
    assert sum_amount(p) == pytest.approx(12.5)


def test_bom_and_header_whitespace():
    assert sum_amount(write("id, amount\n1,3\n", encoding="utf-8-sig")) == 3


def test_empty_file():
    assert sum_amount(write("")) == 0.0


def test_missing_column_raises():
    with pytest.raises(ValueError):
        sum_amount(write("id,price\n1,3\n"))
