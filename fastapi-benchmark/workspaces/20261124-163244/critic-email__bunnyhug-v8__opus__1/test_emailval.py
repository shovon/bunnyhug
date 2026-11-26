import pytest

from emailval import is_valid_email

VALID = [
    "user@example.com",
    "first.last+tag@sub.example.co.uk",
    "o'brien@example.org",
    "a@b.io",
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
    "user@@example.com",
    "a@b@example.com",
    ".user@example.com",
    "user.@example.com",
    "us..er@example.com",
    "user@localhost",
    "user@example..com",
    "user@-example.com",
    "user@example-.com",
    "user@example.c",
    "user@example.123",
    "user@[127.0.0.1]",
    '"quoted"@example.com',
    "user name@example.com",
    "user@example.com\n",
    " user@example.com",
    "üser@example.com",
    "a" * 65 + "@example.com",
    "user@" + "a" * 64 + ".com",
    "u@" + ("a" * 60 + ".") * 5 + "com",  # > 254 chars
]


@pytest.mark.parametrize("s", VALID)
def test_accepts(s):
    assert is_valid_email(s)


@pytest.mark.parametrize("s", INVALID)
def test_rejects(s):
    assert not is_valid_email(s)
