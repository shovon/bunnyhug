import re

_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_ATOM}(?:\.{_ATOM})*")
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_DOMAIN_RE = re.compile(rf"(?:{_LABEL}\.)+[A-Za-z]{{2,63}}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    # shortcut: ASCII only, no quoted local parts, no IDN/punycode TLDs; upgrade if forms must accept them
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or len(local) > 64 or len(domain) > 253:
        return False
    return bool(_LOCAL_RE.fullmatch(local) and _DOMAIN_RE.fullmatch(domain))
