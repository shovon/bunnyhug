import string

# RFC 5321 length limits; RFC 5322 atext for unquoted local parts.
_MAX_TOTAL = 254
_MAX_LOCAL = 64
_MAX_DOMAIN = 253
_MAX_LABEL = 63

_ATEXT = frozenset(string.ascii_letters + string.digits + "!#$%&'*+-/=?^_`{|}~.")
_LABEL = frozenset(string.ascii_letters + string.digits + "-")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Form input is untrusted, so this is strict: ASCII only, no quoted
    local parts, no comments, no whitespace. Plain loops, no regex.
    ken: linear scans; IDN (punycode) and quoted local parts unsupported.
    """
    if not isinstance(s, str) or len(s) > _MAX_TOTAL:
        return False

    local, sep, domain = s.rpartition("@")
    if not sep or not local or len(local) > _MAX_LOCAL:
        return False
    if not all(c in _ATEXT for c in local):
        return False
    if local[0] == "." or local[-1] == "." or ".." in local:
        return False

    if not domain or len(domain) > _MAX_DOMAIN:
        return False
    labels = domain.split(".")
    if len(labels) < 2:  # require a dot: no bare hostnames like user@localhost
        return False
    for label in labels:
        if not 0 < len(label) <= _MAX_LABEL:
            return False
        if label[0] == "-" or label[-1] == "-":
            return False
        if not all(c in _LABEL for c in label):
            return False

    # TLD must be alphabetic (rejects "user@example.1").
    return labels[-1].isalpha()
