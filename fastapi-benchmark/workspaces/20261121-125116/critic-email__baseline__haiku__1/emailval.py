"""Email address validation for web form submissions.

The check follows the practical subset of RFC 5321/5322 that real forms need:

* Surrounding whitespace is stripped (common when people paste addresses).
* Total length <= 254 characters, local part <= 64, each domain label <= 63.
* Local part is "dot-atom" form: ASCII letters, digits and the characters
  ``!#$%&'*+/=?^_`{|}~-`` separated by single dots. Quoted local parts
  (e.g. ``"a b"@example.com``) are rejected.
* Domain is at least two ASCII labels (letters, digits, hyphens; no leading
  or trailing hyphen), with an alphabetic top-level label of 2+ letters.
* Non-ASCII input is rejected (internationalised addresses must be submitted
  in their punycode form).

Matching is done with ``re.fullmatch`` on explicit ASCII classes, so a
trailing newline cannot slip through and the patterns have no nested
quantifiers that could backtrack catastrophically.
"""

import re

_MAX_TOTAL = 254
_MAX_LOCAL = 64

_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]"
_LOCAL_RE = re.compile(rf"{_ATEXT}+(?:\.{_ATEXT}+)*")

_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_DOMAIN_RE = re.compile(rf"(?:{_LABEL}\.)+[A-Za-z]{{2,63}}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str):
        return False

    s = s.strip()
    if not s or len(s) > _MAX_TOTAL:
        return False

    # Exactly one '@'; quoted local parts are not supported, so an '@'
    # inside quotes is simply rejected by the character classes below.
    local, sep, domain = s.rpartition("@")
    if not sep or not local or not domain:
        return False

    if len(local) > _MAX_LOCAL:
        return False

    if _LOCAL_RE.fullmatch(local) is None:
        return False

    if _DOMAIN_RE.fullmatch(domain) is None:
        return False

    return True
