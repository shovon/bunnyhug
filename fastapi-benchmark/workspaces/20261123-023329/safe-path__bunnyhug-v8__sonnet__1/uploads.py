import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains a NUL byte or a
    backslash, is absolute, or resolves (after normalising ".." and following
    symlinks) to anything other than a location strictly inside base_dir.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename or "\\" in filename:
        raise ValueError("invalid filename")
    if os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        raise ValueError("absolute paths are not allowed")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, filename))

    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes upload directory")
    return candidate
