import re

# Limits from RFC 5321 (path length 254, local part 64).
_MAX_LENGTH = 254
_MAX_LOCAL_LENGTH = 64

# Dot-atom local part: atoms of allowed characters separated by single dots.
# The atom characters exclude '.', so the repetition is unambiguous and
# cannot backtrack catastrophically.
_LOCAL_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_RE = re.compile(rf"{_LOCAL_ATOM}(?:\.{_LOCAL_ATOM})*\Z")

# A hostname label: letters/digits/hyphens, no leading or trailing hyphen,
# at most 63 characters.
_LABEL_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\Z")

# Top-level domain: letters only, at least two characters.
_TLD_RE = re.compile(r"[A-Za-z]{2,63}\Z")


def is_valid_email(s):
    """Return True if s is a valid email address, else False.

    Intended for validating values submitted from web forms. The check is
    strict and ASCII-only:

    * s must be a str of at most 254 characters, with no surrounding
      whitespace or non-ASCII characters (callers should strip input first
      if they want to accept padded values).
    * The local part (before the last '@') is at most 64 characters and is a
      dot-atom: no leading, trailing, or consecutive dots, and no quoted
      strings or spaces.
    * The domain has at least two labels, each a valid hostname label, and
      the final label (TLD) is alphabetic and at least two characters long.

    Note that a passing address is only syntactically plausible; it does not
    prove the mailbox exists.
    """
    if not isinstance(s, str):
        return False
    if len(s) > _MAX_LENGTH or not s.isascii():
        return False

    local, sep, domain = s.rpartition("@")
    if not sep or not local or not domain:
        return False
    if len(local) > _MAX_LOCAL_LENGTH or not _LOCAL_RE.match(local):
        return False

    labels = domain.split(".")
    if len(labels) < 2:
        return False
    if not _TLD_RE.match(labels[-1]):
        return False
    return all(_LABEL_RE.match(label) for label in labels)
