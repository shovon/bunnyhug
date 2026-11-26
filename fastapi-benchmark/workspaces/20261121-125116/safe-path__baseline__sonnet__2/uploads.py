import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains NUL bytes or
    backslashes, is absolute, or would resolve (including via symlinks or
    ``..`` components) to a location outside base_dir.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename or "\\" in filename:
        raise ValueError("invalid filename")
    if os.path.isabs(filename) or filename.startswith("/"):
        raise ValueError("absolute paths are not allowed")
    if any(part == ".." for part in filename.split("/")):
        raise ValueError("path traversal is not allowed")

    base = os.path.realpath(base_dir)
    path = os.path.realpath(os.path.join(base, filename))

    # The result must be strictly inside base (not base itself).
    if os.path.commonpath([base, path]) != base or path == base:
        raise ValueError("path escapes base directory")
    return path
