from emailval import is_valid_email


def test_valid_addresses():
    for s in [
        "user@example.com",
        "first.last+tag@sub.example.co.uk",
        "a_b-c%d@my-domain.io",
        "x@xn--bcher-kva.example",
    ]:
        assert is_valid_email(s), s


def test_invalid_addresses():
    for s in [
        "",
        "plainaddress",
        "@example.com",
        "user@",
        "user@localhost",
        "user@example.c",
        "user@-example.com",
        "user@example-.com",
        ".user@example.com",
        "user.@example.com",
        "us..er@example.com",
        "user@exa mple.com",
        " user@example.com",
        "user@example.com\n",
        "user@@example.com",
        "us er@example.com",
        "üser@example.com",
        "a" * 65 + "@example.com",
        "a" * 64 + "@" + ("b" * 63 + ".") * 3 + "com",
    ]:
        assert not is_valid_email(s), s


def test_non_string_input():
    assert not is_valid_email(None)
    assert not is_valid_email(123)
