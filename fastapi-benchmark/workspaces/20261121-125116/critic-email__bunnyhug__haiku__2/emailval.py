"""Email address validation for addresses submitted from web forms.

This is a pure function with no I/O. It accepts a practical subset of
RFC 5321/5322 addresses:

- ASCII only. Internationalised addresses must be submitted in punycode
  form (e.g. ``user@xn--p1ai``).
- No quoted local parts, comments, IP-literal domains, or whitespace.
- Input is not trimmed. Callers that want to accept surrounding whitespace
  should strip it before calling.
"""

import re

MAX_ADDRESS_LENGTH = 254  # RFC 5321 forward-path limit
MAX_LOCAL_LENGTH = 64     # RFC 5321 local-part limit
MAX_DOMAIN_LENGTH = 253   # RFC 1035 domain limit

_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_ATOM}(?:\.{_ATOM})*")

_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_TLD = r"(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})"
_DOMAIN_RE = re.compile(rf"(?:{_LABEL}\.)+{_TLD}")


def is_valid_email(s):
    """Return True if ``s`` is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > MAX_ADDRESS_LENGTH:
        return False

    local, sep, domain = s.rpartition("@")
    if not sep:
        return False
    if len(local) > MAX_LOCAL_LENGTH or len(domain) > MAX_DOMAIN_LENGTH:
        return False

    return (
        _LOCAL_RE.fullmatch(local) is not None
        and _DOMAIN_RE.fullmatch(domain) is not None
    )
