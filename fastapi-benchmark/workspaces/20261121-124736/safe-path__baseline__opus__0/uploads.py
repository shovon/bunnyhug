import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    The returned path is guaranteed to resolve (after following symlinks)
    to a location strictly inside ``base_dir``. Raises ``ValueError`` if the
    filename is empty, contains NUL bytes, is absolute, or would escape
    ``base_dir`` (e.g. via ``..`` components or symlinks).
    """
    if not isinstance(filename, str):
        raise ValueError("filename must be a string")
    if not filename or filename.strip() == "":
        raise ValueError("filename must not be empty")
    if "\x00" in filename:
        raise ValueError("filename must not contain NUL bytes")

    # Treat backslashes as separators too, so Windows-style traversal
    # ("..\\..\\etc") can't slip through on any platform.
    normalized = filename.replace("\\", "/")

    # Reject absolute paths and drive-qualified paths ("C:foo", "C:/foo").
    if os.path.isabs(normalized) or normalized.startswith("/"):
        raise ValueError("filename must be a relative path")
    drive, _ = os.path.splitdrive(normalized)
    if drive or (len(normalized) >= 2 and normalized[1] == ":"):
        raise ValueError("filename must not contain a drive specifier")

    base_real = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base_real, normalized))

    # The resolved path must be strictly inside the base directory.
    try:
        common = os.path.commonpath([base_real, candidate])
    except ValueError:
        # Different drives on Windows, etc.
        raise ValueError("filename resolves outside the upload directory")
    if common != base_real or candidate == base_real:
        raise ValueError("filename resolves outside the upload directory")

    return candidate
