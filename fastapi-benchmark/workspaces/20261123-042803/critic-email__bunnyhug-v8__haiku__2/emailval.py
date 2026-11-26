import re

# Practical subset of RFC 5321/5322 for ASCII addresses, as submitted from web forms.
# Explicit character classes (not \w or \d) keep matching ASCII-only.
_LOCAL_RE = re.compile(
    r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
)
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD_RE = re.compile(r"[A-Za-z]{2,63}")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Accepts ASCII addresses of the form local@domain where:
      - the whole address is at most 254 characters;
      - the local part is 1-64 characters of atext, with dots allowed only
        between atoms (no leading, trailing or doubled dots);
      - the domain is at most 253 characters, has at least two dot-separated
        labels, each label is 1-63 letters/digits/hyphens (no leading or
        trailing hyphen), and the final label (TLD) is 2+ letters.

    Surrounding whitespace is not stripped: " a@b.co" is rejected. Quoted
    local parts and internationalised (non-ASCII) addresses are rejected.
    """
    if not isinstance(s, str) or len(s) > 254:
        return False

    local, sep, domain = s.partition("@")
    if not sep or "@" in domain:
        return False
    if not 1 <= len(local) <= 64 or not 1 <= len(domain) <= 253:
        return False
    if not _LOCAL_RE.fullmatch(local):
        return False

    labels = domain.split(".")
    if len(labels) < 2 or not _TLD_RE.fullmatch(labels[-1]):
        return False
    return all(_LABEL_RE.fullmatch(label) for label in labels[:-1])
