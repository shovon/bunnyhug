import csv
import io

from app.csv_export import neutralize_formula, to_csv


def test_neutralize_formula_prefixes_dangerous_values() -> None:
    assert neutralize_formula("=SUM(A1)") == "'=SUM(A1)"
    assert neutralize_formula("+1") == "'+1"
    assert neutralize_formula("-1") == "'-1"
    assert neutralize_formula("@cmd") == "'@cmd"


def test_neutralize_formula_leaves_safe_values_alone() -> None:
    assert neutralize_formula("hello") == "hello"
    assert neutralize_formula("") == ""


def test_to_csv_writes_header_and_quotes_fields() -> None:
    text = to_csv(["a", "b"], [["x, y", 'say "hi"'], ["1", "2"]])
    rows = list(csv.reader(io.StringIO(text)))
    assert rows == [["a", "b"], ["x, y", 'say "hi"'], ["1", "2"]]
