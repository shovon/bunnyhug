import re

# RFC 5322 dot-atom local part (ASCII only), no quoted strings.
_LOCAL = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD = re.compile(r"[A-Za-z]{2,63}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    shortcut: rejects quoted local parts and IP-literal domains, which are legal but rare in forms; upgrade if users need them.
    Input is not trimmed, so surrounding whitespace makes it invalid; strip it in the form handler.
    """
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or not local or len(local) > 64 or not _LOCAL.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2 or not all(_LABEL.fullmatch(label) for label in labels[:-1]):
        return False
    return _TLD.fullmatch(labels[-1]) is not None
