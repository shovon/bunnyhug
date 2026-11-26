from emailval import is_valid_email

VALID = [
    "user@example.com",
    "first.last@sub.example.co.uk",
    "a+tag@example.org",
    "o'neil@example.com",
    "x@y.io",
    "user_name-1@my-domain.net",
]

INVALID = [
    "",
    "plainaddress",
    "@example.com",
    "user@",
    "user@localhost",
    "user@example",
    "user@example.1",
    "user@.example.com",
    "user@example..com",
    "user@-example.com",
    "user@example-.com",
    ".user@example.com",
    "user.@example.com",
    "us..er@example.com",
    "us er@example.com",
    " user@example.com",
    "user@example.com ",
    "user@example.com\n",
    "user@@example.com",
    "user@exa mple.com",
    "us\"er@example.com",
    "user@exämple.com",
    "üser@example.com",
    "a" * 65 + "@example.com",
    "a" * 64 + "@" + "b" * 63 + "." + "c" * 63 + "." + "d" * 63 + "." + "e" * 63 + ".com",
    "user@" + "a" * 64 + ".com",
    None,
    42,
    b"user@example.com",
]


def test_valid():
    for s in VALID:
        assert is_valid_email(s) is True, s


def test_invalid():
    for s in INVALID:
        assert is_valid_email(s) is False, repr(s)


if __name__ == "__main__":
    test_valid()
    test_invalid()
    print("ok")
