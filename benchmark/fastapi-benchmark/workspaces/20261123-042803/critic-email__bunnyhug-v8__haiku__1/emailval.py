import re

# RFC 5321 limits: 254 octets total, 64 for the local part, 63 per label.
_MAX_TOTAL = 254
_MAX_LOCAL = 64

_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_ATOM}(?:\.{_ATOM})*", re.ASCII)
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", re.ASCII)
_TLD_RE = re.compile(r"[A-Za-z]{2,63}", re.ASCII)


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    ASCII-only, dot-atom local part (no quoted strings), and a domain with
    at least two labels whose last label is alphabetic. Input is not
    stripped: surrounding whitespace makes it invalid.
    """
    if not isinstance(s, str) or len(s) > _MAX_TOTAL:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or not local or len(local) > _MAX_LOCAL:
        return False
    if _LOCAL_RE.fullmatch(local) is None:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None
