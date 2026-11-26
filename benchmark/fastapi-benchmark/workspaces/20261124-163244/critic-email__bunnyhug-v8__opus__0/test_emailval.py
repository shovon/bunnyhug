import pytest

from emailval import is_valid_email

VALID = [
    "user@example.com",
    "first.last+tag@sub.example.co.uk",
    "o'brien@example.ie",
    "x@xn--bcher-kva.xn--p1ai",
    "a" * 64 + "@example.com",
]

INVALID = [
    None,
    123,
    "",
    "plainaddress",
    "@example.com",
    "user@",
    "user@localhost",
    "user@@example.com",
    "a@b@example.com",
    ".user@example.com",
    "user.@example.com",
    "us..er@example.com",
    "user name@example.com",
    "user@example.com\n",
    " user@example.com",
    "user@-example.com",
    "user@example-.com",
    "user@example..com",
    "user@example.c0m",
    "user@example.c",
    "user@[127.0.0.1]",
    '"quoted"@example.com',
    "üser@example.com",
    "a" * 65 + "@example.com",
    "user@" + "a" * 64 + ".com",
    "user@" + ".".join(["a" * 60] * 5) + ".com",  # > 254 total
]


@pytest.mark.parametrize("s", VALID)
def test_accepts(s):
    assert is_valid_email(s)


@pytest.mark.parametrize("s", INVALID)
def test_rejects(s):
    assert not is_valid_email(s)
