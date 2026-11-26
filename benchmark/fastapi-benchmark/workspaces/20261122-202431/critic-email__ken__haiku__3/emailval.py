import re

# Dot-atom local part: atoms of RFC 5322 atext joined by single dots.
# No leading, trailing, or doubled dots; no quoted strings.
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]"
_LOCAL_RE = re.compile(_ATEXT + r"+(?:\." + _ATEXT + r"+)*")

# One DNS label: letters/digits, interior hyphens allowed, 1-63 chars.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")

# Top-level domain: letters only, at least two.
_TLD_RE = re.compile(r"[A-Za-z]{2,63}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Form-input check: ASCII only, dot-atom local part, dotted domain with
    an alphabetic TLD. Rejects quoted local parts, IP-literal domains and
    internationalized (non-ASCII) addresses.
    """
    if not isinstance(s, str) or len(s) > 254:
        return False

    # rpartition: the last '@' splits; any other '@' lands in local and fails.
    local, sep, domain = s.rpartition("@")
    if not sep or not 1 <= len(local) <= 64 or not _LOCAL_RE.fullmatch(local):
        return False

    if not 1 <= len(domain) <= 253:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels[:-1]):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None
