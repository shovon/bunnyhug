from emailval import is_valid_email


def test_valid_addresses():
    for s in [
        "user@example.com",
        "first.last@sub.example.co.uk",
        "a+tag@example.org",
        "o'brien@example.com",
        "x@ab.io",
        "user_1-2@my-domain.com",
    ]:
        assert is_valid_email(s), s


def test_invalid_addresses():
    for s in [
        "",
        "plainaddress",
        "@example.com",
        "user@",
        "user@localhost",
        "user@@example.com",
        "user@exa mple.com",
        " user@example.com",
        "user@example.com ",
        ".user@example.com",
        "user.@example.com",
        "us..er@example.com",
        "user@-example.com",
        "user@example-.com",
        "user@example..com",
        "user@example.com.",
        "user@example.c",
        "user@example.c0m",
        "user@123",
        "\"quoted\"@example.com",
        "user@exämple.com",
        "a" * 65 + "@example.com",
        "a" * 64 + "@" + "b" * 63 + "." + "c" * 63 + "." + "d" * 63 + "." + "e" * 63 + ".com",
    ]:
        assert not is_valid_email(s), s


def test_non_strings():
    for v in [None, 42, b"user@example.com", ["user@example.com"]]:
        assert not is_valid_email(v), v
