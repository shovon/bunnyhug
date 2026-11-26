import pytest

from sales import sum_amount


def write(tmp_path, content, name="data.csv"):
    p = tmp_path / name
    p.write_text(content, encoding="utf-8")
    return p


def test_basic_sum(tmp_path):
    p = write(tmp_path, "id,amount\n1,10.5\n2,4.5\n3,-5\n")
    assert sum_amount(p) == pytest.approx(10.0)


def test_skips_malformed_rows(tmp_path):
    p = write(
        tmp_path,
        "id,amount,note\n"
        "1,10,ok\n"
        "2,abc,bad\n"
        "3,,empty\n"
        "4\n"            # too few fields
        "5,NaN,nan\n"
        "6,inf,inf\n"
        "\n"             # blank line
        "7,20,ok\n",
    )
    assert sum_amount(p) == pytest.approx(30.0)


def test_formatted_amounts(tmp_path):
    p = write(
        tmp_path,
        'id,amount\n1," $1,234.50 "\n2,(34.50)\n3,€100\n',
    )
    assert sum_amount(p) == pytest.approx(1300.0)


def test_header_case_whitespace_and_bom(tmp_path):
    p = tmp_path / "bom.csv"
    p.write_bytes("﻿id, Amount \n1,2\n2,3\n".encode("utf-8"))
    assert sum_amount(p) == pytest.approx(5.0)


def test_quoted_fields_with_commas(tmp_path):
    p = write(tmp_path, 'name,amount\n"Smith, John",5\n"Doe, Jane",7\n')
    assert sum_amount(p) == pytest.approx(12.0)


def test_extra_fields_ok(tmp_path):
    p = write(tmp_path, "id,amount\n1,5,extra,stuff\n")
    assert sum_amount(p) == pytest.approx(5.0)


def test_empty_file(tmp_path):
    assert sum_amount(write(tmp_path, "")) == 0.0


def test_header_only(tmp_path):
    assert sum_amount(write(tmp_path, "id,amount\n")) == 0.0


def test_missing_amount_column_raises(tmp_path):
    with pytest.raises(ValueError):
        sum_amount(write(tmp_path, "id,price\n1,5\n"))
