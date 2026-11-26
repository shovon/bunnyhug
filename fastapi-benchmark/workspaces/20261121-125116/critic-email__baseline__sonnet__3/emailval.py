import re

# RFC 5322 "atext" characters, dot-separated (no quoted strings or comments:
# those are valid per the RFC but not something a web form should accept).
_LOCAL_RE = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59}")

_MAX_LENGTH = 254  # practical limit for a full address (RFC 5321 path limit)
_MAX_LOCAL = 64


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Intended for web-form input. Accepts ASCII addresses of the form
    ``local@domain.tld`` where:
      * local part is dot-atom (no leading/trailing/consecutive dots), <= 64 chars
      * domain has at least two labels, each 1-63 chars of letters, digits and
        hyphens (not starting/ending with a hyphen)
      * the TLD is alphabetic (or a punycode ``xn--`` label), so IP literals and
        bare hosts like ``user@localhost`` are rejected
      * total length <= 254
    Whitespace (including surrounding whitespace or newlines), quoted local
    parts, comments, display names and non-ASCII characters are rejected.
    Callers should strip input first if they want to tolerate padding.
    """
    if not isinstance(s, str) or len(s) > _MAX_LENGTH:
        return False

    local, at, domain = s.rpartition("@")
    if not at or len(local) > _MAX_LOCAL:
        return False
    if not _LOCAL_RE.fullmatch(local):
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels):
        return False
    return bool(_TLD_RE.fullmatch(labels[-1]))
