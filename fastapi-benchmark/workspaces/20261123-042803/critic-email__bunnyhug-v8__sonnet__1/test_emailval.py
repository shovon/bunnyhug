import pytest

from emailval import is_valid_email


@pytest.mark.parametrize("s", ["a@b.co", "first.last+tag@sub.example.com", "o'brien@ex-ample.org"])
def test_valid(s):
    assert is_valid_email(s)


@pytest.mark.parametrize(
    "s",
    [
        "", "plain", "@x.com", "a@", "a@b", "a@@b.com", "a b@x.com", "a@x.com\n",
        ".a@x.com", "a.@x.com", "a..b@x.com", "a@-x.com", "a@x-.com", "a@x..com",
        "a@x.123", "a@[1.2.3.4]", "é@x.com", "a" * 65 + "@x.com", None, 5,
    ],
)
def test_invalid(s):
    assert not is_valid_email(s)
