import string

# RFC 5322 atext, minus quoting: what web forms and real mailboxes use.
_ATEXT = frozenset(string.ascii_letters + string.digits + "!#$%&'*+/=?^_`{|}~-")
_LABEL = frozenset(string.ascii_letters + string.digits + "-")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Accepts the practical subset of RFC 5321/5322: dot-atom local part,
    ASCII hostname domain with at least two labels. Rejects quoted local
    parts, comments, IP-literal domains, and non-ASCII (IDN callers should
    punycode the domain first). No whitespace is tolerated: strip upstream.
    """
    if not isinstance(s, str) or len(s) > 254:
        return False
    local, at, domain = s.rpartition("@")
    if not at or not 1 <= len(local) <= 64:
        return False
    # dot-atom: non-empty runs of atext joined by single dots
    for part in local.split("."):
        if not part or not _ATEXT.issuperset(part):
            return False
    labels = domain.split(".")
    if len(labels) < 2:
        return False
    for lab in labels:
        if not 1 <= len(lab) <= 63 or not _LABEL.issuperset(lab):
            return False
        if lab[0] == "-" or lab[-1] == "-":
            return False
    return not labels[-1].isdigit()  # all-numeric TLD would read as an IP


if __name__ == "__main__":
    good = ["a@b.co", "john.doe+tag@example.com", "x_y@sub.example.org",
            "o'brien@example.ie", "a@xn--bcher-kva.example", "1@2.io"]
    bad = ["", "a", "a@b", "@b.com", "a@", "a@@b.com", "a b@c.com",
           "a@b.com\n", " a@b.com", ".a@b.com", "a.@b.com", "a..b@c.com",
           "a@-b.com", "a@b-.com", "a@b..com", "a@b.c_m", "a@1.2.3.4",
           "a@[1.2.3.4]", '"a b"@c.com', "é@b.com", "a@bé.com",
           "a" * 65 + "@b.com", "a@" + "b" * 64 + ".com",
           "a@" + ".".join(["b" * 60] * 5) + ".com", None, 5, b"a@b.com"]
    for s in good:
        assert is_valid_email(s), s
    for s in bad:
        assert not is_valid_email(s), s
    print("ok")
