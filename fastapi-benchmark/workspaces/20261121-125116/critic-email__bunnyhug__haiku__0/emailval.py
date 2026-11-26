"""Email address validation for web form submissions.

This is a pragmatic check, not a full RFC 5322 parser. It accepts the
addresses people actually type into forms and rejects the ones that cannot
be delivered to:

- The address must be a str of printable ASCII, at most 254 characters.
- Exactly one "@" separates the local part from the domain.
- Local part: 1-64 characters of dot-atom text (no quoted strings, no
  comments, no leading/trailing/consecutive dots).
- Domain: at least two dot-separated labels, each 1-63 characters of
  letters, digits and hyphens (no leading/trailing hyphen), total <= 253.
  The top-level label must be at least two characters and not all digits.

Surrounding whitespace is rejected rather than silently stripped, so the
caller decides whether to trim form input.

Internationalised (non-ASCII) addresses are rejected; convert them to
punycode before validating if they need to be supported.
"""

import re

MAX_ADDRESS_LENGTH = 254
MAX_LOCAL_LENGTH = 64
MAX_DOMAIN_LENGTH = 253

_LOCAL_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(_LOCAL_ATOM + r"(?:\." + _LOCAL_ATOM + r")*")
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str):
        return False
    if len(s) > MAX_ADDRESS_LENGTH or not s.isascii():
        return False

    local, sep, domain = s.rpartition("@")
    if not sep:
        return False

    if not 1 <= len(local) <= MAX_LOCAL_LENGTH or not _LOCAL_RE.fullmatch(local):
        return False

    if not 1 <= len(domain) <= MAX_DOMAIN_LENGTH:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels):
        return False

    tld = labels[-1]
    return len(tld) >= 2 and not tld.isdigit()
