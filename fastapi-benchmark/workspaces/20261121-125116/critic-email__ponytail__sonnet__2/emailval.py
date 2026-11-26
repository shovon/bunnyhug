import re

# shortcut: ASCII-only, no quoted locals/IP-literal domains/IDN; upgrade if internationalized addresses are needed.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_EMAIL = re.compile(rf"{_ATOM}(?:\.{_ATOM})*@(?:{_LABEL}\.)+{_LABEL}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    return (
        isinstance(s, str)
        and len(s) <= 254
        and s.partition("@")[0].__len__() <= 64
        and _EMAIL.fullmatch(s) is not None
    )


if __name__ == "__main__":
    good = ["a@b.co", "john.doe+tag@example.com", "x_y@sub.example.org"]
    bad = ["", "a@b", "a@@b.co", ".a@b.co", "a..b@b.co", "a.@b.co", "a@-b.co",
           "a b@b.co", "a@b.co\n", "@b.co", "a@b..co", None, "a@b.c" + "o" * 300]
    assert all(is_valid_email(e) for e in good)
    assert not any(is_valid_email(e) for e in bad)
