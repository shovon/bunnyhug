from emailval import is_valid_email


def test_valid():
    for s in ["a@b.co", "first.last+tag@sub.example.com", "o'neil@x-y.org", "_@a1.io"]:
        assert is_valid_email(s), s


def test_invalid():
    for s in [
        "", "plain", "@x.com", "a@", "a@localhost", "a@@b.com", "a b@x.com",
        ".a@x.com", "a.@x.com", "a..b@x.com", "a@-x.com", "a@x-.com", "a@x..com",
        "a@x.com\n", " a@x.com", "a@x.com.", "é@x.com",
        "a" * 65 + "@x.com", "a@" + "b" * 250 + ".com", None, 123,
    ]:
        assert not is_valid_email(s), s
