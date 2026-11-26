"""Email address validation for web form input.

Accepts a practical subset of RFC 5321/5322 addresses:
  - ASCII only; no whitespace or control characters (input is not stripped).
  - Dot-atom local part (no quoted strings, no comments).
  - Domain made of LDH labels with at least one dot and an alphabetic TLD.
  - Length limits: local part <= 64, whole address <= 254.
"""

import re

_LOCAL_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_LOCAL_ATOM}(?:\.{_LOCAL_ATOM})*")

_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_DOMAIN_RE = re.compile(rf"(?:{_LABEL}\.)+[A-Za-z]{{2,63}}")

_MAX_TOTAL = 254
_MAX_LOCAL = 64


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str):
        return False
    if len(s) > _MAX_TOTAL or s.count("@") != 1:
        return False
    local, domain = s.split("@")
    return (
        0 < len(local) <= _MAX_LOCAL
        and _LOCAL_RE.fullmatch(local) is not None
        and _DOMAIN_RE.fullmatch(domain) is not None
    )
