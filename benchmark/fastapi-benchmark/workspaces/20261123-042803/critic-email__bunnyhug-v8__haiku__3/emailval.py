import re

# RFC 5321/5322-style limits and an ASCII-only dot-atom local part.
_MAX_ADDRESS_LENGTH = 254
_MAX_LOCAL_LENGTH = 64

_LOCAL_RE = re.compile(
    r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
    r"(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
)
_DOMAIN_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"[A-Za-z]{2,63}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Input is not normalised: surrounding whitespace makes it invalid, so the
    caller should strip form input first if that is wanted.
    """
    if not isinstance(s, str) or len(s) > _MAX_ADDRESS_LENGTH:
        return False

    local, sep, domain = s.rpartition("@")
    if not sep or not local or not domain:
        return False
    if len(local) > _MAX_LOCAL_LENGTH or not _LOCAL_RE.fullmatch(local):
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_DOMAIN_LABEL_RE.fullmatch(label) for label in labels):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None
