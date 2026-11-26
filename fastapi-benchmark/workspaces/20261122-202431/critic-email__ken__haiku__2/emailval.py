import re

# ken: ASCII only, no quoted local parts, no IP-literal domains. Covers what
# web forms realistically submit; widen only when a real address is rejected.
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(_ATEXT + r"(?:\." + _ATEXT + r")*")
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"[A-Za-z]{2,63}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Strict: no surrounding whitespace (caller strips), no control characters,
    total length <= 254, local part <= 64 (RFC 5321).
    """
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, at, domain = s.rpartition("@")
    if not at or len(local) > 64 or not _LOCAL_RE.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2 or not _TLD_RE.fullmatch(labels[-1]):
        return False
    return all(_LABEL_RE.fullmatch(label) for label in labels[:-1])
