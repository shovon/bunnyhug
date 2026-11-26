import re

# shortcut: no quoted local parts, IP-literal domains or internationalized (non-ASCII) addresses;
# upgrade if you need EAI support.
_LOCAL = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_EMAIL = re.compile(rf"({_LOCAL})@((?:{_LABEL}\.)+[A-Za-z](?:[A-Za-z0-9-]{{0,61}}[A-Za-z0-9])?)")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > 254:
        return False
    m = _EMAIL.fullmatch(s)  # fullmatch: `$` would accept a trailing newline
    return bool(m) and len(m.group(1)) <= 64


if __name__ == "__main__":
    good = ["a@b.co", "john.doe+tag@example.com", "x_y@sub.example.org", "a@xn--bcher-kva.de"]
    bad = ["", None, "a", "a@b", "@b.com", "a@", "a..b@c.com", ".a@c.com", "a.@c.com",
           "a b@c.com", "a@-b.com", "a@b-.com", "a@b..com", "a@b.c1m"[:0] or "a@b.123",
           "a@b.com\n", "a@@b.com", "a" * 65 + "@b.com", "a@" + "b" * 64 + ".com",
           "a@b.com" + "m" * 250, "é@b.com"]
    assert all(is_valid_email(g) for g in good)
    assert not any(is_valid_email(b) for b in bad)
    print("ok")
