import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    The returned path is absolute, fully resolved (symlinks followed), and
    guaranteed to lie strictly inside ``base_dir``. Raises ``ValueError`` if
    the filename is empty, contains NUL bytes, is absolute, or would resolve
    to a location outside ``base_dir`` (via ``..``, symlinks, drive letters,
    etc.).
    """
    if not isinstance(filename, str):
        raise ValueError("filename must be a string")
    if not filename or "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat backslashes as separators too, so Windows-style traversal
    # ("..\\..\\etc") is rejected regardless of the host OS.
    normalized = filename.replace("\\", "/")
    has_drive = len(normalized) >= 2 and normalized[1] == ":" and normalized[0].isalpha()
    if os.path.isabs(normalized) or os.path.splitdrive(normalized)[0] or has_drive:
        raise ValueError("absolute paths are not allowed")

    base = os.path.realpath(os.fspath(base_dir))
    candidate = os.path.realpath(os.path.join(base, normalized))

    # Must be strictly inside base (not base itself).
    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes upload directory")

    return candidate
