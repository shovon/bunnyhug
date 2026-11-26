import re

# Practical validation for addresses submitted via web forms (pure, no I/O).
# Accepts: dot-atom local part (RFC 5322 atext), hostname-style domain with
# at least two labels. Rejects: quoted local parts, IP-literal domains,
# comments, display names, whitespace, and non-ASCII (IDNs must be punycode).

_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL = re.compile(rf"{_ATEXT}(?:\.{_ATEXT})*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")

_MAX_TOTAL = 254
_MAX_LOCAL = 64
_MAX_DOMAIN = 253


def _valid_domain(domain):
    if not domain or len(domain) > _MAX_DOMAIN:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not all(_LABEL.fullmatch(label) for label in labels):
        return False
    # An all-numeric TLD would make this look like an IP address.
    return not labels[-1].isdigit()


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > _MAX_TOTAL:
        return False
    local, at, domain = s.rpartition("@")
    if not at or not local or len(local) > _MAX_LOCAL:
        return False
    return _LOCAL.fullmatch(local) is not None and _valid_domain(domain)
