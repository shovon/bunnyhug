import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is not a plain path that stays inside
    base_dir (absolute paths, '..' escapes, NUL bytes, drive letters, and
    symlinks pointing outside base_dir are all rejected).
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat backslashes as separators too, so Windows-style input can't
    # smuggle traversal or absolute paths past the checks.
    normalized = filename.replace("\\", "/")
    if normalized.startswith("/") or (len(normalized) > 1 and normalized[1] == ":"):
        raise ValueError("absolute paths are not allowed")
    if any(part == ".." for part in normalized.split("/")):
        raise ValueError("path traversal is not allowed")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, filename))

    # Must be strictly inside base (not base itself, not a sibling like base2).
    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes base directory")

    return candidate
