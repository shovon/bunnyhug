import re

# Practical subset of RFC 5321/5322 for web-form input. Shortcut: ASCII only and no
# quoted local parts or IP-literal domains, so some technically valid addresses are
# rejected; upgrade if internationalized addresses must be accepted.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL = rf"{_ATOM}(?:\.{_ATOM})*"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_DOMAIN = rf"(?:{_LABEL}\.)+[A-Za-z]{{2,63}}"
_EMAIL_RE = re.compile(rf"{_LOCAL}@{_DOMAIN}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, sep, _ = s.rpartition("@")
    if not sep or len(local) > 64:
        return False
    return _EMAIL_RE.fullmatch(s) is not None
