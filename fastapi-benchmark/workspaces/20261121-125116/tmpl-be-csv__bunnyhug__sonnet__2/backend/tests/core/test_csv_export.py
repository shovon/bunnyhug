from app.core.csv_export import rows_to_csv


def test_rows_to_csv_orders_columns_and_ignores_extras() -> None:
    out = rows_to_csv(["a", "b"], [{"b": 2, "a": 1, "z": 9}])
    assert out == "a,b\r\n1,2\r\n"


def test_rows_to_csv_handles_none_missing_and_quoting() -> None:
    out = rows_to_csv(["a", "b"], [{"a": None}, {"a": 'x,"y"', "b": "l1\nl2"}])
    assert out == 'a,b\r\n,\r\n"x,""y""","l1\nl2"\r\n'


def test_rows_to_csv_neutralises_formulas() -> None:
    out = rows_to_csv(["a"], [{"a": "=1+1"}])
    assert out == "a\r\n'=1+1\r\n"


def test_rows_to_csv_header_only_when_empty() -> None:
    assert rows_to_csv(["a"], []) == "a\r\n"
