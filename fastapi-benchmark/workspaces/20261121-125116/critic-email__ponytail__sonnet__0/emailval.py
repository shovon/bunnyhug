import re

# shortcut: ASCII-only, no quoted locals, no IP-literal or internationalized domains; upgrade if those are needed.
_EMAIL = re.compile(
    r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
    r"@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+"
    r"[A-Za-z](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
)


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    # fullmatch: `$` would accept a trailing newline.
    return (
        isinstance(s, str)
        and len(s) <= 254
        and _EMAIL.fullmatch(s) is not None
        and len(s.partition("@")[0]) <= 64
    )


if __name__ == "__main__":
    for ok in ["a@b.co", "first.last+tag@example.com", "o'neil@sub.example.org"]:
        assert is_valid_email(ok), ok
    for bad in ["", None, "a@b", "a@@b.co", ".a@b.co", "a..b@b.co", "a@-b.co",
                "a b@b.co", "a@b.co\n", "a@b.c0m1-", "@b.co", "a@b.co.", "a" * 65 + "@b.co"]:
        assert not is_valid_email(bad), bad
    print("ok")
