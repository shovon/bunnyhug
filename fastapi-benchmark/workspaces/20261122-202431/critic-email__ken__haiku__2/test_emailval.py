from emailval import is_valid_email


def test_valid():
    for s in [
        "user@example.com",
        "first.last@sub.example.co.uk",
        "a+tag@x-y.io",
        "o'neil@example.org",
        "a" * 64 + "@example.com",
    ]:
        assert is_valid_email(s), s


def test_invalid():
    for s in [
        "",
        "plainaddress",
        "@example.com",
        "user@",
        "user@localhost",
        "user@example",
        "user@example.c",
        "user@-example.com",
        "user@example-.com",
        "user@exa..mple.com",
        ".user@example.com",
        "user.@example.com",
        "us..er@example.com",
        "us er@example.com",
        "user@exa mple.com",
        "user@example.com\n",
        " user@example.com",
        "user@@example.com",
        "user@example.com@evil.com",
        "a" * 65 + "@example.com",
        "é@example.com",
        "user@exämple.com",
        "a" * 64 + "@" + ("b" * 63 + ".") * 3 + "com",
        None,
        42,
    ]:
        assert not is_valid_email(s), repr(s)


if __name__ == "__main__":
    test_valid()
    test_invalid()
    print("ok")
