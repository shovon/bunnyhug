import re

_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
# shortcut: ASCII only, no quoted locals, no IP-literal domains, no IDN/unicode;
# punycode (xn--) domains work. Upgrade if internationalized addresses are needed.
_EMAIL = re.compile(rf"{_ATOM}(?:\.{_ATOM})*@(?:{_LABEL}\.)+[A-Za-z][A-Za-z0-9-]{{0,61}}[A-Za-z0-9]")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > 254:
        return False
    # fullmatch: `$` would accept a trailing newline
    if not _EMAIL.fullmatch(s):
        return False
    return len(s.split("@")[0]) <= 64


if __name__ == "__main__":
    good = ["a@b.co", "john.doe+tag@example.com", "x_y@sub.example.org", "a@xn--p1ai.xn--p1ai"]
    bad = ["", None, 5, "a@b", "a@@b.com", "@b.com", "a@.com", "a..b@c.com", ".a@c.com",
           "a.@c.com", "a b@c.com", "a@c.com\n", "a@-c.com", "a@c-.com", "a@c.c",
           "a@c.123", "a" * 65 + "@c.com", "a@" + "b" * 64 + ".com", "é@c.com"]
    assert all(is_valid_email(x) for x in good)
    assert not any(is_valid_email(x) for x in bad)
    print("ok")
