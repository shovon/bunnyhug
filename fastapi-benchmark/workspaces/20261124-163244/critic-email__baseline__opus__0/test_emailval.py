import pytest

from emailval import is_valid_email

VALID = [
    "user@example.com",
    "first.last@example.com",
    "user+tag@example.co.uk",
    "USER@EXAMPLE.COM",
    "a@b.io",
    "o'brien@example.ie",
    "x_y-z@sub.domain.example.org",
    "!#$%&'*+/=?^_`{|}~-@example.com",
    "user@my-domain.com",
    "user@123.example.com",
    "user@bücher.de",
    "user@xn--bcher-kva.de",
    "user@example.xn--p1ai",
    "a" * 64 + "@example.com",
    "user@" + "a" * 63 + ".com",
]

INVALID = [
    "",
    "plainaddress",
    "@example.com",
    "user@",
    "user@@example.com",
    "user@ex@ample.com",
    "user@localhost",
    "user@example",
    "user@example.",
    "user@.example.com",
    "user@example..com",
    "user@-example.com",
    "user@example-.com",
    "user@exa_mple.com",
    "user@example.c",
    "user@example.123",
    "user@1.2.3.4",
    "user@[192.168.0.1]",
    "user@ab--cd.com",
    ".user@example.com",
    "user.@example.com",
    "us..er@example.com",
    '"john doe"@example.com',
    "john doe@example.com",
    "user(comment)@example.com",
    "user@exam ple.com",
    " user@example.com",
    "user@example.com ",
    "user@example.com\n",
    "user\t@example.com",
    "user@example.com\x00",
    "üser@example.com",
    "a" * 65 + "@example.com",
    "user@" + "a" * 64 + ".com",
    "user@" + ".".join(["a" * 63] * 4) + ".com",  # domain > 253
    "a" * 64 + "@" + ".".join(["b" * 60] * 4) + ".com",  # total > 254
    "user,name@example.com",
    "user@example.com<script>",
    "<user@example.com>",
]


@pytest.mark.parametrize("addr", VALID)
def test_valid(addr):
    assert is_valid_email(addr) is True


@pytest.mark.parametrize("addr", INVALID)
def test_invalid(addr):
    assert is_valid_email(addr) is False


@pytest.mark.parametrize("value", [None, 123, b"user@example.com", ["a@b.com"]])
def test_non_string_returns_false(value):
    assert is_valid_email(value) is False
