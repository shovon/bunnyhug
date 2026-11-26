import re

# Practical subset of RFC 5321/5322 for web forms: dot-atom local part,
# DNS-style domain with at least two labels. No quoted strings, comments,
# IP literals or internationalised (non-ASCII) addresses.
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL = re.compile(rf"{_ATEXT}(?:\.{_ATEXT})*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD = re.compile(r"[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or not 1 <= len(local) <= 64 or not _LOCAL.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    return all(_LABEL.fullmatch(l) for l in labels[:-1]) and bool(
        _TLD.fullmatch(labels[-1])
    )
