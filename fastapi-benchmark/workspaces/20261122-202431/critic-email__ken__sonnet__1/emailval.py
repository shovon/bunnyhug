import string

# RFC 5322 dot-atom characters for the local part.
_LOCAL = frozenset(string.ascii_letters + string.digits + "!#$%&'*+-/=?^_`{|}~")
_LABEL = frozenset(string.ascii_letters + string.digits + "-")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Deliberately the practical subset for web forms: dot-atom local part,
    ASCII hostname domain with at least two labels. Rejects quoted local
    parts, comments, IP-literal domains, and internationalized (non-ASCII)
    addresses. Hand-scanned, no regex, so no `$`-matches-before-newline
    surprise and no backtracking.
    """
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, at, domain = s.rpartition("@")
    if not at or not 1 <= len(local) <= 64:
        return False

    # Local: atoms of _LOCAL chars separated by single dots.
    for atom in local.split("."):
        if not atom or not _LOCAL.issuperset(atom):
            return False

    # Domain: >= 2 labels, each 1-63 of [A-Za-z0-9-], no edge hyphens.
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    for label in labels:
        if not 1 <= len(label) <= 63 or not _LABEL.issuperset(label):
            return False
        if label[0] == "-" or label[-1] == "-":
            return False
    # TLD can't be all digits (blocks "a@1.2.3.4" and "a@b.123").
    return not labels[-1].isdigit()
