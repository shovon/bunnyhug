"""Email address validation for addresses submitted from web forms.

Accepts the practical subset of RFC 5321/5322 that real mailboxes use:
a dot-atom local part and a hostname domain with an alphabetic TLD.
Quoted local parts, comments, IP-literal domains and dotless hosts are
rejected on purpose: they are legal but almost always typos or abuse
when typed into a form.
"""

import re

_MAX_ADDRESS = 254  # RFC 5321 forward-path limit minus the angle brackets
_MAX_LOCAL = 64
_MAX_LABEL = 63

# Dot-atom: atext runs separated by single dots, no leading/trailing dot.
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_ATEXT}(?:\.{_ATEXT})*")

# Hostname label: alphanumerics and inner hyphens, 1-63 chars.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
# TLD: letters only, or an IDN A-label (xn--...).
_TLD_RE = re.compile(r"[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > _MAX_ADDRESS:
        return False

    local, sep, domain = s.rpartition("@")
    if not sep or not local or not domain or len(local) > _MAX_LOCAL:
        return False

    # fullmatch (not `$`) so a trailing newline can't slip through.
    if not _LOCAL_RE.fullmatch(local):
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None
