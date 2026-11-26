import re

# Dot-atom local part (no quoted strings), ASCII domain with a 2+ letter TLD.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL = rf"{_ATOM}(?:\.{_ATOM})*"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_DOMAIN = rf"{_LABEL}(?:\.{_LABEL})*\.[A-Za-z]{{2,}}"
_EMAIL_RE = re.compile(rf"{_LOCAL}@{_DOMAIN}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    # Limits from RFC 5321: 64 chars local part, 254 chars total.
    if not isinstance(s, str) or len(s) > 254:
        return False
    if len(s.rpartition("@")[0]) > 64:
        return False
    return _EMAIL_RE.fullmatch(s) is not None
