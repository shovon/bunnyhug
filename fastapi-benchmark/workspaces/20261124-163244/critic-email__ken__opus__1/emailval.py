import re

# Stolen from the WHATWG HTML spec's <input type=email> rule, tightened to
# RFC 5321 dot-atom (no leading/trailing/double dots in the local part) and
# requiring a dotted domain, since "user@localhost" is useless from a web form.
# Deliberately rejected: quoted local parts, IP-literal domains, comments,
# raw Unicode (IDN must arrive as punycode "xn--"). Browsers reject them too.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_EMAIL = re.compile(rf"{_ATOM}(?:\.{_ATOM})*@{_LABEL}(?:\.{_LABEL})+")


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str):
        return False
    # RFC 5321 limits: 254 for the path, 64 for the local part.
    if len(s) > 254:
        return False
    if len(s.rpartition("@")[0]) > 64:
        return False
    # fullmatch, not match + "$": "$" accepts a trailing "\n", which is
    # exactly the header-injection byte a form validator must refuse.
    return _EMAIL.fullmatch(s) is not None
