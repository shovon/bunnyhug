import re

# Pragmatic web-form rule (RFC 5321/5322 subset): ASCII dot-atom local part,
# DNS-style domain with at least two labels and an alphabetic TLD.
# Quoted strings, comments, IP literals and internationalised addresses are rejected.
_LOCAL_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL = re.compile(rf"{_LOCAL_ATOM}(?:\.{_LOCAL_ATOM})*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD = re.compile(r"[A-Za-z]{2,63}")

_MAX_TOTAL = 254
_MAX_LOCAL = 64


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > _MAX_TOTAL:
        return False
    local, at, domain = s.rpartition("@")
    if not at or len(local) > _MAX_LOCAL:
        return False
    if not _LOCAL.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    return all(_LABEL.fullmatch(label) for label in labels[:-1]) and bool(
        _TLD.fullmatch(labels[-1])
    )
