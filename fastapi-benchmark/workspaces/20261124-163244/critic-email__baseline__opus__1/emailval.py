"""Practical email address validation for web form input.

This intentionally does NOT accept everything RFC 5321/5322 technically
allows (quoted local parts, comments, IP-literal domains, bare hostnames).
Those forms are almost never legitimate in web form submissions and are a
common source of injection and parsing bugs downstream. What it accepts is
roughly the HTML5 ``<input type="email">`` grammar, tightened with the SMTP
length limits and a few structural rules.
"""

import re

# Characters allowed in an unquoted local part (RFC 5322 "atext").
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]"
# dot-atom: atoms separated by single dots, no leading/trailing dot.
_LOCAL_RE = re.compile(rf"{_ATEXT}+(?:\.{_ATEXT}+)*")
# DNS label: 1-63 alphanumerics/hyphens, not starting or ending with hyphen.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")

_MAX_ADDRESS_LEN = 254  # RFC 5321 path limit (256) minus the angle brackets
_MAX_LOCAL_LEN = 64
_MAX_DOMAIN_LEN = 253


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Rules:
      * ``s`` must be a ``str`` of at most 254 characters, ASCII only, with
        no whitespace or control characters (callers should strip form
        input before validating if they want to tolerate padding).
      * Exactly one ``@`` separating a non-empty local part and domain.
      * Local part: at most 64 chars, dot-atom form (no leading, trailing,
        or consecutive dots; no quoted strings).
      * Domain: at most 253 chars, at least two dot-separated labels, each
        label 1-63 chars of letters/digits/hyphens not starting or ending
        with a hyphen; no trailing dot; the top-level label must not be
        all digits (rejects things like ``user@1.2.3.4``).
    """
    if not isinstance(s, str):
        return False
    if not s or len(s) > _MAX_ADDRESS_LEN:
        return False
    # Rejects non-ASCII, whitespace, newlines (header injection), NULs, etc.
    # Every allowed character is in the printable ASCII range 0x21-0x7E.
    if any(not ("!" <= ch <= "~") for ch in s):
        return False

    if s.count("@") != 1:
        return False
    local, domain = s.split("@")

    if not local or len(local) > _MAX_LOCAL_LEN:
        return False
    if not _LOCAL_RE.fullmatch(local):
        return False

    if not domain or len(domain) > _MAX_DOMAIN_LEN:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL_RE.fullmatch(label) for label in labels):
        return False
    if labels[-1].isdigit():
        return False

    return True
