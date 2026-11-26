_LOCAL_CHARS = frozenset(
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&'*+-/=?^_`{|}~."
)
_LABEL_CHARS = frozenset(
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-"
)


def _local_ok(local):
    """RFC 5321 local part, ASCII atext plus dots; no quoted strings."""
    if not 1 <= len(local) <= 64:
        return False
    if local[0] == "." or local[-1] == "." or ".." in local:
        return False
    return all(c in _LOCAL_CHARS for c in local)


def _domain_ok(domain):
    """Hostname with at least two labels; TLD is letters only."""
    if not 1 <= len(domain) <= 253:
        return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    for label in labels:
        if not 1 <= len(label) <= 63:
            return False
        if label[0] == "-" or label[-1] == "-":
            return False
        if not all(c in _LABEL_CHARS for c in label):
            return False
    return labels[-1].isalpha()


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Strict ASCII subset for web form input. Input is not stripped:
    leading/trailing whitespace makes it invalid, so trim in the form handler.
    """
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, sep, domain = s.rpartition("@")
    if not sep:
        return False
    return _local_ok(local) and _domain_ok(domain)
