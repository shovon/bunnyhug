import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains NUL bytes, is
    absolute, or would resolve to a location outside base_dir (via "..",
    symlinks, or drive/UNC tricks).
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat backslashes as separators too, so Windows-style traversal
    # ("..\\..\\x") is rejected regardless of platform.
    normalized = filename.replace("\\", "/")
    if normalized.startswith("/") or os.path.isabs(filename):
        raise ValueError("absolute paths are not allowed")
    # Reject drive-letter prefixes such as "C:foo" or "C:/foo".
    if len(normalized) >= 2 and normalized[1] == ":" and normalized[0].isalpha():
        raise ValueError("drive paths are not allowed")
    if ".." in normalized.split("/"):
        raise ValueError("path traversal is not allowed")

    base_real = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base_real, normalized))

    # The result must be strictly inside base_dir (not base_dir itself).
    if os.path.commonpath([base_real, candidate]) != base_real or candidate == base_real:
        raise ValueError("path escapes base directory")

    return candidate
