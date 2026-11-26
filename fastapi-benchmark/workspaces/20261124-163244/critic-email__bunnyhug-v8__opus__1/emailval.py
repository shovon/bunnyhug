"""Email address validation for addresses submitted from web forms.

Accepts the practical subset of RFC 5321/5322 that real mailboxes use:
a dot-atom local part and a hostname domain with a dotted TLD. Quoted local
parts, comments, IP-literal domains and dotless domains are rejected; they
are legal in the RFCs but are almost always typos or abuse in form input.
"""

import re

_MAX_ADDRESS = 254  # RFC 5321 forward-path limit minus angle brackets
_MAX_LOCAL = 64
_MAX_LABEL = 63

# RFC 5322 atext, ASCII only; dots allowed only between atoms.
_LOCAL = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
# Hostname label: alnum at both ends, hyphens inside.
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?")
# TLD: letters, or an IDNA punycode label (xn--...).
_TLD = re.compile(r"[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > _MAX_ADDRESS:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or len(local) > _MAX_LOCAL or not _LOCAL.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(len(l) <= _MAX_LABEL and _LABEL.fullmatch(l) for l in labels):
        return False
    return _TLD.fullmatch(labels[-1]) is not None
