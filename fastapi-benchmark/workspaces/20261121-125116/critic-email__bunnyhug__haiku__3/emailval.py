"""Email address validation for values submitted from web forms.

The check is deliberately conservative:
  * ASCII only (no internationalised addresses).
  * Local part is a dot-atom (no quoted strings, no comments).
  * Domain must be a dotted hostname with an alphabetic TLD (no IP literals).
  * No surrounding whitespace is tolerated; trim input before calling if needed.
"""

import re

_MAX_TOTAL_LENGTH = 254  # RFC 5321 path limit
_MAX_LOCAL_LENGTH = 64   # RFC 5321 local-part limit

# Atoms are fullmatched, so no trailing-newline ambiguity from `$`.
_LOCAL_ATOM_RE = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+")
_DOMAIN_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"[A-Za-z]{2,63}")


def _is_valid_local_part(local):
    if not local or len(local) > _MAX_LOCAL_LENGTH:
        return False
    # split('.') yields empty atoms for leading, trailing or doubled dots,
    # which fail the fullmatch below.
    return all(_LOCAL_ATOM_RE.fullmatch(atom) for atom in local.split("."))


def _is_valid_domain(domain):
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_DOMAIN_LABEL_RE.fullmatch(label) for label in labels):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > _MAX_TOTAL_LENGTH:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep:
        return False
    return _is_valid_local_part(local) and _is_valid_domain(domain)
