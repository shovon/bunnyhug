import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    The filename must be a plain name: no path separators (either '/' or
    '\\'), no NUL bytes, and not '.' or '..'. As a second line of defence,
    the resolved path (following symlinks) must lie strictly inside base_dir.

    Raises ValueError if the filename is rejected.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("filename must be a non-empty string")
    if "\x00" in filename or "/" in filename or "\\" in filename:
        raise ValueError("filename must not contain path separators")
    if filename in (".", ".."):
        raise ValueError("filename must not be '.' or '..'")

    base = os.path.realpath(base_dir)
    candidate = os.path.join(base_dir, filename)
    resolved = os.path.realpath(candidate)

    if resolved == base or os.path.commonpath([base, resolved]) != base:
        raise ValueError("resolved upload path escapes base directory")

    return candidate
