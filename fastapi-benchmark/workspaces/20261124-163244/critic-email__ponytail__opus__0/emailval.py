import re

# WHATWG <input type=email> rule, tightened: dot-atom local part (no leading/trailing/double dots)
# and at least one dot in the domain.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_EMAIL = re.compile(rf"{_ATOM}(?:\.{_ATOM})*@{_LABEL}(?:\.{_LABEL})+")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    # shortcut: no quoted local parts, IP-literal domains or non-ASCII (IDN/SMTPUTF8); add if users need them.
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, _, _ = s.partition("@")
    return len(local) <= 64 and _EMAIL.fullmatch(s) is not None
