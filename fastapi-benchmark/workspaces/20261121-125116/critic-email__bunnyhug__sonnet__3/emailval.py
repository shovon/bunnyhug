import re

_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL = re.compile(rf"{_ATEXT}(?:\.{_ATEXT})*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")

_MAX_TOTAL = 254
_MAX_LOCAL = 64
_MAX_DOMAIN = 253


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Pragmatic web-form validation (a strict subset of RFC 5321/5322):
    - exactly one "@"; no whitespace, quotes, comments or IP literals
    - local part: dot-atom, <= 64 chars (no leading/trailing/double dots)
    - domain: >= 2 DNS labels of letters/digits/hyphens (no leading or
      trailing hyphen, <= 63 chars each), non-numeric TLD, <= 253 chars
    - total length <= 254
    ASCII only; internationalized addresses are rejected. Input is not
    stripped: surrounding whitespace is invalid.
    """
    if not isinstance(s, str) or len(s) > _MAX_TOTAL:
        return False
    local, sep, domain = s.partition("@")
    if not sep or "@" in domain:
        return False
    if not 0 < len(local) <= _MAX_LOCAL or not _LOCAL.fullmatch(local):
        return False
    if len(domain) > _MAX_DOMAIN:
        return False
    labels = domain.split(".")
    if len(labels) < 2 or not all(_LABEL.fullmatch(l) for l in labels):
        return False
    return not labels[-1].isdigit()
