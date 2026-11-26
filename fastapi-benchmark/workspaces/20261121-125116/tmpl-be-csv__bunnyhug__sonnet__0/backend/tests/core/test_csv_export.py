from app.core.csv_export import to_csv


def test_header_only() -> None:
    assert to_csv(["a", "b"], []) == "a,b\r\n"


def test_quotes_none_and_formulas() -> None:
    out = to_csv(["a", "b"], [['x,"y"', None], ["=1+1", 3]])
    assert out == 'a,b\r\n"x,""y""",\r\n\'=1+1,3\r\n'
