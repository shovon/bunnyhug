from app.core.csv_export import rows_to_csv


def test_rows_to_csv_orders_columns_and_ignores_extras() -> None:
    out = rows_to_csv(["a", "b"], [{"b": 2, "a": 1, "c": 3}])
    assert out == "a,b\r\n1,2\r\n"


def test_rows_to_csv_quotes_and_handles_none() -> None:
    out = rows_to_csv(["a", "b"], [{"a": 'x,"y"', "b": None}])
    assert out == 'a,b\r\n"x,""y""",\r\n'


def test_rows_to_csv_neutralises_formulas() -> None:
    out = rows_to_csv(["a"], [{"a": "=1+1"}])
    assert out == "a\r\n'=1+1\r\n"
