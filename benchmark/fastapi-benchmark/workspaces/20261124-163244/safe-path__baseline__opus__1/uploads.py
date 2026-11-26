import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    The returned path is absolute, fully resolved (symlinks followed), and
    guaranteed to lie strictly inside ``base_dir``. Raises ``ValueError`` if
    the filename is empty, contains NUL bytes, is absolute, or would escape
    ``base_dir`` (e.g. via ``..`` components or symlinks).
    """
    if not isinstance(filename, str):
        raise ValueError("filename must be a string")
    if not filename or "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat backslashes as separators too, so Windows-style traversal
    # ("..\\..\\etc\\passwd") can't slip through on any platform.
    normalized = filename.replace("\\", "/")

    # Reject absolute paths and drive-qualified paths (e.g. "C:foo").
    if normalized.startswith("/") or os.path.isabs(normalized) or os.path.splitdrive(normalized)[0]:
        raise ValueError("absolute paths are not allowed")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, normalized))

    # Must be strictly inside base (not base itself, not a sibling like
    # "/uploads-evil" when base is "/uploads").
    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes upload directory")

    return candidate
