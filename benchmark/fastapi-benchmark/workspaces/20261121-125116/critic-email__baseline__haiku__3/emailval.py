import re

# Local part (RFC 5322 "dot-atom" form): one or more atoms of allowed
# characters, separated by single dots. No leading, trailing, or repeated dots.
_ATOM_CHARS = r"A-Za-z0-9!#$%&'*+/=?^_`{|}~-"
_LOCAL_RE = re.compile(rf"[{_ATOM_CHARS}]+(?:\.[{_ATOM_CHARS}]+)*")

# Domain: two or more labels. Each label is 1-63 letters/digits/hyphens,
# not starting or ending with a hyphen. The final label (TLD) is alphabetic,
# 2-63 characters.
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_DOMAIN_RE = re.compile(rf"(?:{_LABEL}\.)+[A-Za-z]{{2,63}}")

_MAX_TOTAL_LENGTH = 254  # RFC 5321 limit on a forward path
_MAX_LOCAL_LENGTH = 64
_MAX_DOMAIN_LENGTH = 253


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Intended for addresses submitted through web forms. The check is strict:
    - s must be a str; surrounding whitespace is not stripped, so " a@b.co"
      is rejected rather than silently accepted.
    - Only ASCII addresses are accepted. Quoted local parts, comments, and
      IP-literal domains are rejected.
    - Length limits follow RFC 5321 (254 total, 64 local, 253 domain).
    """
    if not isinstance(s, str):
        return False
    if len(s) > _MAX_TOTAL_LENGTH or s.count("@") != 1:
        return False

    local, _, domain = s.partition("@")
    if not local or not domain:
        return False
    if len(local) > _MAX_LOCAL_LENGTH or len(domain) > _MAX_DOMAIN_LENGTH:
        return False

    return bool(_LOCAL_RE.fullmatch(local) and _DOMAIN_RE.fullmatch(domain))
