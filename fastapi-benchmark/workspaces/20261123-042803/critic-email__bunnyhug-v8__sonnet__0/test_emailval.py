import pytest

from emailval import is_valid_email


@pytest.mark.parametrize(
    "s",
    ["a@b.co", "first.last+tag@sub.example.com", "o'brien@example.org", "x@xn--p1ai.xn--p1ai"],
)
def test_valid(s):
    assert is_valid_email(s)


@pytest.mark.parametrize(
    "s",
    [
        "", "plain", "@example.com", "a@", "a@b", "a@b.c", "a@b.123",
        "a..b@example.com", ".a@example.com", "a.@example.com",
        "a b@example.com", "a@example.com\n", "a@-x.com", "a@x-.com",
        "a@x..com", "a@@example.com", "é@example.com", "a" * 65 + "@example.com",
        "a@" + "b" * 64 + ".com", None, 5,
    ],
)
def test_invalid(s):
    assert not is_valid_email(s)
