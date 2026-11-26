import re

# Practical web-form subset of RFC 5321/5322: dot-atom local part, DNS-name domain.
# Rejected on purpose: quoted local parts, comments, IP-literal domains,
# internationalized (non-ASCII) addresses, single-label domains.
_LOCAL = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
_LABEL = re.compile(r"[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, at, domain = s.rpartition("@")
    if not at or len(local) > 64 or not _LOCAL.fullmatch(local):
        return False
    labels = domain.split(".")
    if len(labels) < 2 or not all(_LABEL.fullmatch(l) for l in labels):
        return False
    return not labels[-1].isdigit()  # all-numeric TLD would look like an IP
