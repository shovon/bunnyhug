from emailval import is_valid_email

GOOD = [
    "a@b.co",
    "john.doe@example.com",
    "user+tag@sub.example.co.uk",
    "o'brien@example.ie",
    "x_y-z@my-host.io",
    "UPPER@EXAMPLE.COM",
    "a@xn--bcher-kva.example",
    "1@123.example.com",
    "a" * 64 + "@example.com",
]

BAD = [
    "",
    "plain",
    "@example.com",
    "user@",
    "user@@example.com",
    "a@b@example.com",
    "user@localhost",
    ".user@example.com",
    "user.@example.com",
    "us..er@example.com",
    "user@-example.com",
    "user@example-.com",
    "user@example..com",
    "user@.example.com",
    "user@example.com.",
    "user@1.2.3.4",
    "user@[127.0.0.1]",
    '"quoted"@example.com',
    "us er@example.com",
    "user@exa mple.com",
    "user@example.com\n",
    "\nuser@example.com",
    "user@example.com\x00",
    "üser@example.com",
    "user@bücher.example",
    "<script>@example.com",
    "a" * 65 + "@example.com",
    "a@" + "b" * 64 + ".com",
    "a@" + ("b" * 60 + ".") * 5 + "com",  # 310 chars > 254
    None,
    123,
    b"a@b.co",
]


def test_all():
    for s in GOOD:
        assert is_valid_email(s) is True, s
    for s in BAD:
        assert is_valid_email(s) is False, repr(s)


if __name__ == "__main__":
    test_all()
    print("ok")
