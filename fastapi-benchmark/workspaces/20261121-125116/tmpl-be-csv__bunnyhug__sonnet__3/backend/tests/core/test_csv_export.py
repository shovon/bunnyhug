from app.core.csv_export import rows_to_csv


def test_rows_to_csv_orders_columns_and_ignores_extras() -> None:
    out = rows_to_csv(["a", "b"], [{"b": 2, "a": 1, "c": 3}])
    assert out.splitlines() == ["a,b", "1,2"]


def test_rows_to_csv_missing_and_none_are_empty() -> None:
    out = rows_to_csv(["a", "b"], [{"a": None}])
    assert out.splitlines() == ["a,b", ","]


def test_rows_to_csv_quotes_special_characters() -> None:
    out = rows_to_csv(["a"], [{"a": 'x,"y"'}])
    assert out.splitlines()[1] == '"x,""y"""'


def test_rows_to_csv_neutralises_formulas() -> None:
    out = rows_to_csv(["a"], [{"a": "=1+1"}])
    assert out.splitlines()[1] == "'=1+1"


def test_rows_to_csv_header_only_when_empty() -> None:
    assert rows_to_csv(["a", "b"], []).splitlines() == ["a,b"]
