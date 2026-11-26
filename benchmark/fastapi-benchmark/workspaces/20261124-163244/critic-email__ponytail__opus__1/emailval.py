import re

# Based on the WHATWG <input type="email"> rule, tightened: no leading/trailing/double dots
# in the local part, and the domain needs a dot (rejects "a@localhost").
# shortcut: ASCII only, no quoted local parts or IP-literal domains; upgrade if users need IDN/unicode addresses.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_EMAIL = re.compile(rf"{_ATOM}(?:\.{_ATOM})*@{_LABEL}(?:\.{_LABEL})+")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > 254:
        return False
    # fullmatch, not $: "$" would accept a trailing newline from form input.
    if not _EMAIL.fullmatch(s):
        return False
    return len(s.rsplit("@", 1)[0]) <= 64
