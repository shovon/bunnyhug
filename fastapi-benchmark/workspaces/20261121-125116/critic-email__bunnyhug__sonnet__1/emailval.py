import re

# RFC 5321 length limits.
_MAX_TOTAL = 254
_MAX_LOCAL = 64
_MAX_LABEL = 63

# Local part: dot-atom (RFC 5322) -- atoms of atext chars separated by single dots.
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_ATEXT}(?:\.{_ATEXT})*")

# Domain label: alphanumerics and inner hyphens.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Pragmatic validation for web-form input: ASCII dot-atom local part and a
    fully-qualified hostname domain (at least two labels, non-numeric TLD).
    Quoted local parts, comments, and IP-literal domains are rejected.
    Surrounding whitespace is not stripped; callers should trim first.
    """
    if not isinstance(s, str) or len(s) > _MAX_TOTAL:
        return False

    local, sep, domain = s.rpartition("@")
    if not sep or not local or not domain or len(local) > _MAX_LOCAL:
        return False
    if not _LOCAL_RE.fullmatch(local):
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(len(l) <= _MAX_LABEL and _LABEL_RE.fullmatch(l) for l in labels):
        return False
    # A TLD is never purely numeric (rejects things like "a@1.2.3.4").
    return not labels[-1].isdigit()
