import re

_LOCAL = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")


def is_valid_email(s: object) -> bool:
    """Return True if s is a valid email address, else False.

    Practical web-form rules (dot-atom form of RFC 5322, ASCII only):
    - exactly one "@"; total length <= 254, local part <= 64
    - local part: dot-separated runs of atext characters (no leading,
      trailing or consecutive dots); quoted strings/comments not accepted
    - domain: at least two dot-separated labels of 1-63 letters, digits or
      hyphens (not starting/ending with a hyphen); final label not all digits
    - no whitespace is tolerated or stripped; non-strings are invalid
    """
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, sep, domain = s.partition("@")
    if not sep or "@" in domain or len(local) > 64:
        return False
    if not _LOCAL.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2 or not all(_LABEL.fullmatch(l) for l in labels):
        return False
    return not labels[-1].isdigit()
