import re

# RFC 5322 "atext" characters allowed in an unquoted dot-atom local part.
_LOCAL_RE = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Intended for web-form input: a practical subset of RFC 5321/5322.
    - Exactly one "@"; no surrounding whitespace, quotes or comments.
    - Local part: dot-atom, max 64 chars (no leading/trailing/double dots).
    - Domain: dot-separated LDH labels (max 63 chars each), at least two
      labels, alphabetic (or punycode) TLD; no IP literals.
    - Total length max 254. Non-ASCII input is rejected (use punycode).
    """
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or "@" in local:
        return False
    if not local or len(local) > 64 or not _LOCAL_RE.fullmatch(local):
        return False
    if len(domain) > 253:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels):
        return False
    return _TLD_RE.fullmatch(labels[-1]) is not None
