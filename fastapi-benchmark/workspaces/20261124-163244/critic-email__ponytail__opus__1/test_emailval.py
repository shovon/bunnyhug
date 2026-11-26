from emailval import is_valid_email


def test_valid():
    for s in ["a@b.co", "first.last+tag@sub.example.com", "x_y-z@ex-ample.org", "o'neil@example.ie"]:
        assert is_valid_email(s), s


def test_invalid():
    for s in [
        "", "plain", "@example.com", "a@", "a@localhost", "a@@b.com", "a b@c.com",
        ".a@b.com", "a.@b.com", "a..b@c.com", "a@-b.com", "a@b-.com", "a@b..com",
        "a@b.com\n", " a@b.com", "a@b.com ", "a@b_c.com", "ü@b.com",
        "a" * 65 + "@b.com", "a@" + "b" * 250 + ".com", None, 123,
    ]:
        assert not is_valid_email(s), repr(s)
