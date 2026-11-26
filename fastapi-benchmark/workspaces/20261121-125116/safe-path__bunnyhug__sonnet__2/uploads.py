import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains NUL bytes or
    backslashes, is absolute, or would resolve (after normalisation and
    symlink resolution) to anywhere outside base_dir.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename or "\\" in filename:
        raise ValueError("invalid filename")
    if os.path.isabs(filename) or filename.startswith("/"):
        raise ValueError("absolute paths are not allowed")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, filename))

    # The target must be strictly inside base (not base itself).
    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes upload directory")
    return candidate
