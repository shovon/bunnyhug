"""Email address validation for values submitted from web forms.

The check is intentionally strict and ASCII-only: it accepts the common
dot-atom form of addresses (RFC 5322 / RFC 5321 limits) and rejects quoted
local parts, IP-literal domains, comments, whitespace, and internationalized
addresses. Callers should trim surrounding whitespace before validating.
"""

import re

# RFC 5321 length limits.
_MAX_TOTAL_LENGTH = 254
_MAX_LOCAL_LENGTH = 64

# Local part: dot-atom of RFC 5322 "atext" characters. The character class
# excludes '.', so the repetition is unambiguous (no catastrophic backtracking).
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]"
_LOCAL_RE = re.compile(rf"{_ATEXT}+(?:\.{_ATEXT}+)*")

# Domain label: letters/digits, optional hyphens inside, 1-63 chars.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")

# Top-level domain: alphabetic only, at least two characters.
_TLD_RE = re.compile(r"[A-Za-z]{2,63}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str):
        return False
    if len(s) > _MAX_TOTAL_LENGTH or s.count("@") != 1:
        return False

    local, domain = s.split("@")

    if not local or len(local) > _MAX_LOCAL_LENGTH:
        return False
    if _LOCAL_RE.fullmatch(local) is None:
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels[:-1]):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None
