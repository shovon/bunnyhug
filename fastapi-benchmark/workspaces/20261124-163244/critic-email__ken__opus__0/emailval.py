import re

# Stolen from the WHATWG HTML spec's <input type=email> rule, tightened to
# RFC 5322 dot-atom for the local part (no leading/trailing/double dots) and
# requiring a dotted domain with a non-numeric TLD, since a web form wants a
# deliverable address, not "user@localhost". Quoted local parts, IP-literal
# domains, comments and raw Unicode (IDN must arrive as punycode) are rejected
# on purpose: legal per RFC, but in a form field they are typos or attacks.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_TLD = r"(?=[A-Za-z0-9-]*[A-Za-z])" + _LABEL
_EMAIL = re.compile(
    rf"{_ATOM}(?:\.{_ATOM})*@(?:{_LABEL}\.)+{_TLD}"
)


def is_valid_email(s):
    """Return True if s is a valid email address, else False."""
    if not isinstance(s, str):
        return False
    # RFC 5321 limits: 254 for the path, 64 for the local part.
    if len(s) > 254:
        return False
    local, sep, _ = s.rpartition("@")
    if not sep or len(local) > 64:
        return False
    # fullmatch, not match + "$": "$" accepts a trailing newline.
    return _EMAIL.fullmatch(s) is not None
