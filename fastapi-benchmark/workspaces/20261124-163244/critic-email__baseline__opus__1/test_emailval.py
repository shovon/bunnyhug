import pytest

from emailval import is_valid_email


@pytest.mark.parametrize(
    "addr",
    [
        "user@example.com",
        "first.last@example.co.uk",
        "user+tag@example.com",
        "u@e.io",
        "USER@EXAMPLE.COM",
        "o'brien@example.com",
        "a_b-c@sub-domain.example.org",
        "x@xn--bcher-kva.example",
        "123@example.com",
        "user@123.example.com",
        "!#$%&'*+/=?^_`{|}~-@example.com",
        "a" * 64 + "@example.com",
        "u@" + ".".join(["a" * 63] * 3) + ".com",
    ],
)
def test_valid(addr):
    assert is_valid_email(addr) is True


@pytest.mark.parametrize(
    "addr",
    [
        "",
        "plainaddress",
        "@example.com",
        "user@",
        "user@@example.com",
        "a@b@example.com",
        "user@localhost",
        "user@example",
        "user@example.com.",
        "user@.example.com",
        "user@example..com",
        "user@-example.com",
        "user@example-.com",
        "user@exa_mple.com",
        "user@1.2.3.4",
        "user@[127.0.0.1]",
        ".user@example.com",
        "user.@example.com",
        "us..er@example.com",
        '"quoted"@example.com',
        "user name@example.com",
        " user@example.com",
        "user@example.com ",
        "user@example.com\n",
        "user@example.com\r\nBcc: victim@example.com",
        "user\x00@example.com",
        "üser@example.com",
        "user@exämple.com",
        "user(comment)@example.com",
        "user,other@example.com",
        "<user@example.com>",
        "a" * 65 + "@example.com",
        "u@" + "a" * 64 + ".com",
        "u@" + ".".join(["a" * 63] * 4) + ".com",  # over 254 total
    ],
)
def test_invalid(addr):
    assert is_valid_email(addr) is False


@pytest.mark.parametrize("value", [None, 123, b"user@example.com", ["a@b.com"]])
def test_non_string(value):
    assert is_valid_email(value) is False
