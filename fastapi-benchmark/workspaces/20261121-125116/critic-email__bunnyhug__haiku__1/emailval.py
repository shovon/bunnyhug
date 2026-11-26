"""Email address validation for web form input.

Accepts a conservative, ASCII-only subset of RFC 5321/5322 addresses:
  - dot-atom local parts (no quoted strings, no comments)
  - domain names made of LDH labels with an alphabetic TLD (no IP literals,
    no internationalised domain names)
Surrounding whitespace is NOT stripped: the caller decides how to normalise
input, and a value with stray whitespace is reported as invalid.
"""

import re

_MAX_TOTAL_LENGTH = 254   # RFC 5321 forward-path limit
_MAX_LOCAL_LENGTH = 64    # RFC 5321 local-part limit
_MAX_DOMAIN_LENGTH = 253  # RFC 1035 presentation limit

# atext characters from RFC 5322, restricted to ASCII.
_LOCAL_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(_LOCAL_ATOM + r"(?:\." + _LOCAL_ATOM + r")*")

# RFC 1123 host label: alphanumerics and hyphens, no leading/trailing hyphen,
# at most 63 characters.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"[A-Za-z]{2,63}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > _MAX_TOTAL_LENGTH:
        return False

    local, sep, domain = s.rpartition("@")
    if not sep or not local or not domain:
        return False

    if len(local) > _MAX_LOCAL_LENGTH or _LOCAL_RE.fullmatch(local) is None:
        return False

    if len(domain) > _MAX_DOMAIN_LENGTH:
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels[:-1]):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None
