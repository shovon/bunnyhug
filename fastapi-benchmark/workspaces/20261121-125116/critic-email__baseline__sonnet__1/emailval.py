import re

_LOCAL_RE = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Practical validation for web-form input (a strict subset of RFC 5321/5322):
    - ASCII only; dot-atom local part (no quoted strings or comments)
    - exactly one "@"; local part <= 64 chars, total <= 254 chars
    - domain: at least two dot-separated labels, each 1-63 chars of letters,
      digits, hyphens (not at the ends); alphabetic (or punycode) TLD, so IP
      literals and numeric TLDs are rejected
    - no whitespace or control characters; surrounding whitespace is not
      stripped (callers should strip first if desired)
    """
    if not isinstance(s, str) or len(s) > 254:
        return False

    local, sep, domain = s.rpartition("@")
    if not sep or len(local) > 64 or "@" in local:
        return False

    if not _LOCAL_RE.fullmatch(local):
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels):
        return False
    return bool(_TLD_RE.fullmatch(labels[-1]))
