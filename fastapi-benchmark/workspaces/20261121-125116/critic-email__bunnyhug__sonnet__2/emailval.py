import re

# Pure, I/O-free validation suited to web-form input.
# Accepts the practical subset of RFC 5321/5322: a dot-atom local part and a
# hostname domain with at least two labels. Quoted local parts, comments,
# and IP-literal domains are deliberately rejected.

_MAX_ADDRESS = 254
_MAX_LOCAL = 64
_MAX_DOMAIN = 253
_MAX_LABEL = 63

_ATEXT = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_ATEXT}(?:\.{_ATEXT})*")
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?")


def _valid_domain(domain):
    if not domain or len(domain) > _MAX_DOMAIN:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    for label in labels:
        if len(label) > _MAX_LABEL or not _LABEL_RE.fullmatch(label):
            return False
    # An all-numeric TLD would make this look like an IP address.
    return not labels[-1].isdigit()


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > _MAX_ADDRESS:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep or not local or len(local) > _MAX_LOCAL:
        return False
    return bool(_LOCAL_RE.fullmatch(local)) and _valid_domain(domain)
