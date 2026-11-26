import re

_LOCAL_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_LOCAL_ATOM}(?:\.{_LOCAL_ATOM})*")
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?")
_TLD_RE = re.compile(r"(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Intended for web-form input: a practical subset of RFC 5321/5322.
    Accepts dot-atom local parts and hostname domains with at least two
    labels. Rejects quoted strings, comments, IP-literal domains, display
    names, and surrounding whitespace.
    """
    if not isinstance(s, str):
        return False
    # Length limits: 254 overall, 64 local part.
    if len(s) > 254 or not s.isascii():
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or not local or not domain or len(local) > 64:
        return False
    if not _LOCAL_RE.fullmatch(local):
        return False
    if len(domain) > 253:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(len(l) <= 63 and _LABEL_RE.fullmatch(l) for l in labels):
        return False
    return bool(_TLD_RE.fullmatch(labels[-1]))
