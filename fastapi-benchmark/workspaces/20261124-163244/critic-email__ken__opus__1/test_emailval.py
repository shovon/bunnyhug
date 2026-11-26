from emailval import is_valid_email

GOOD = [
    "a@b.co",
    "user.name+tag@example.com",
    "x_y-z@sub.domain.example.org",
    "o'brien@example.ie",
    "1234@xn--bcher-kva.example",
    "a" * 64 + "@example.com",
]

BAD = [
    None,
    123,
    b"a@b.co",
    "",
    "plain",
    "@example.com",
    "user@",
    "user@localhost",
    "a@@b.com",
    "a@b@c.com",
    ".a@b.com",
    "a.@b.com",
    "a..b@c.com",
    "a@-b.com",
    "a@b-.com",
    "a@b..com",
    "a@.b.com",
    "a@b.com.",
    "a b@c.com",
    "a@b.com\n",
    "a@b.com\r\nBcc: x@y.com",
    '"quoted"@example.com',
    "user@[127.0.0.1]",
    "üser@example.com",
    "user@exämple.com",
    "a" * 65 + "@example.com",
    "a@" + "b" * 64 + ".com",
    "a@" + ".".join(["b" * 60] * 5) + ".com",
]


def test_good():
    for s in GOOD:
        assert is_valid_email(s), s


def test_bad():
    for s in BAD:
        assert not is_valid_email(s), s


if __name__ == "__main__":
    test_good()
    test_bad()
    print("ok")
