import re

# Practical web-form subset of RFC 5321/5322, not the full grammar:
# dot-atom local part (no quoted strings, no comments), ASCII-only
# hostname domain with at least two labels. No IP-literal domains.
# IDN domains must be submitted in punycode (xn--...).
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL = re.compile(_ATEXT + r"(?:\." + _ATEXT + r")*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, at, domain = s.rpartition("@")
    if not at or not local or len(local) > 64:
        return False
    # fullmatch: no trailing-newline loophole that `$` has.
    if not _LOCAL.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2 or not all(_LABEL.fullmatch(x) for x in labels):
        return False
    # TLD can't be all digits (blocks "a@1.2" and dotted-quad forms).
    return not labels[-1].isdigit()
