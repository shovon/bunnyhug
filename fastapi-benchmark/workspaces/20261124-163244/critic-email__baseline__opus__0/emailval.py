"""Pragmatic email address validation for web-form input.

This deliberately accepts a *practical* subset of RFC 5321/5322 rather than
everything the RFCs technically allow. Constructs that are legal but almost
never legitimate in a form submission (and frequently abused) are rejected:

* quoted local parts (``"john doe"@example.com``)
* comments (``john(comment)@example.com``)
* IP-address literals (``user@[192.168.0.1]``)
* single-label / dotless domains (``user@localhost``)
* any whitespace or control characters, including leading/trailing ones

Internationalized domain names (e.g. ``user@bücher.de``) are accepted and
checked after IDNA encoding. The local part must be ASCII.
"""

import re

__all__ = ["is_valid_email"]

# RFC 5321 limits.
_MAX_ADDRESS_LEN = 254  # max forward-path (256) minus the angle brackets
_MAX_LOCAL_LEN = 64
_MAX_DOMAIN_LEN = 253
_MAX_LABEL_LEN = 63

# RFC 5322 "atext": printable ASCII except specials and space.
_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]"
# dot-atom: atoms separated by single dots, no leading/trailing dot.
_LOCAL_RE = re.compile(rf"{_ATEXT}+(?:\.{_ATEXT}+)*\Z")

# LDH label: letters, digits, hyphens; no leading/trailing hyphen.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\Z")
# TLD: alphabetic, or an IDNA A-label (xn--...). All-numeric TLDs are
# rejected so things like "user@1.2.3.4" don't slip through.
_TLD_RE = re.compile(r"(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})\Z")


def _to_ascii_domain(domain):
    """Return the ASCII (IDNA) form of ``domain``, or None if not encodable."""
    if domain.isascii():
        return domain
    try:
        ascii_domain = domain.encode("idna").decode("ascii")
    except (UnicodeError, ValueError):
        return None
    return ascii_domain


def _is_valid_domain(domain):
    if not domain or domain.endswith("."):
        # Trailing-dot FQDNs are valid DNS but not in an email address.
        return False

    ascii_domain = _to_ascii_domain(domain)
    if ascii_domain is None or len(ascii_domain) > _MAX_DOMAIN_LEN:
        return False

    labels = ascii_domain.split(".")
    if len(labels) < 2:
        return False

    for label in labels:
        if not label or len(label) > _MAX_LABEL_LEN:
            return False
        if not _LABEL_RE.match(label):
            return False
        # Hyphens in positions 3-4 are reserved for A-labels ("xn--").
        if label[2:4] == "--" and not label.lower().startswith("xn--"):
            return False

    return bool(_TLD_RE.match(labels[-1]))


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Never raises: non-string input simply returns False. Input is not
    stripped or normalized; callers that want to tolerate surrounding
    whitespace should ``.strip()`` before calling.
    """
    if not isinstance(s, str) or not s:
        return False

    # Exactly one "@" (quoted local parts, the only way to have more, are
    # intentionally unsupported).
    if s.count("@") != 1:
        return False

    local, domain = s.split("@")

    if not local or len(local) > _MAX_LOCAL_LEN:
        return False
    if not local.isascii() or not _LOCAL_RE.match(local):
        return False

    if not _is_valid_domain(domain):
        return False

    # Overall length is measured on the on-the-wire (ASCII) form.
    ascii_domain = _to_ascii_domain(domain)
    if len(local) + 1 + len(ascii_domain) > _MAX_ADDRESS_LEN:
        return False

    return True
