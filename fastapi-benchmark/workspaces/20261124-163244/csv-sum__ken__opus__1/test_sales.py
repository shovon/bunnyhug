import pytest

from sales import sum_amount


def write(tmp_path, text, encoding="utf-8"):
    p = tmp_path / "s.csv"
    p.write_text(text, encoding=encoding)
    return p


def test_clean(tmp_path):
    p = write(tmp_path, "id,amount\n1,10.5\n2,4.5\n")
    assert sum_amount(p) == 15.0


def test_malformed_rows_skipped(tmp_path):
    p = write(tmp_path,
              "id,amount,note\n"
              "1,10,ok\n"
              "2,abc,bad number\n"
              "3,,empty\n"
              "4\n"                      # short row
              "5,nan,not finite\n"
              "6,inf,not finite\n"
              "\n"                       # blank line
              '7," 2.5 ","quoted, comma"\n'
              "8,-1,refund\n")
    assert sum_amount(p) == 11.5


def test_bom_and_header_case(tmp_path):
    p = write(tmp_path, " Amount ,id\n3,a\n4,b\n", encoding="utf-8-sig")
    assert sum_amount(p) == 7.0


def test_empty_file(tmp_path):
    assert sum_amount(write(tmp_path, "")) == 0.0


def test_missing_column(tmp_path):
    with pytest.raises(ValueError):
        sum_amount(write(tmp_path, "id,price\n1,2\n"))
