import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is not a plain file name that resolves
    inside base_dir (absolute paths, "..", separators, NUL bytes, symlink
    escapes, or an empty name).
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")
    # Reject both separator styles regardless of host OS, plus drive/absolute forms.
    if "/" in filename or "\\" in filename or os.path.isabs(filename):
        raise ValueError("invalid filename")
    if filename in (".", "..") or os.path.splitdrive(filename)[0]:
        raise ValueError("invalid filename")

    base = os.path.realpath(base_dir)
    path = os.path.realpath(os.path.join(base, filename))
    if os.path.dirname(path) != base:
        raise ValueError("filename escapes base directory")
    return path
