import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is not a plain file name that resolves
    inside base_dir (path traversal, absolute paths, NUL bytes, symlink
    escapes, etc.).
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat both separator styles as separators, regardless of platform,
    # and reject any directory component outright.
    if "/" in filename or "\\" in filename:
        raise ValueError("filename must not contain path separators")
    if filename in (".", "..") or os.path.isabs(filename):
        raise ValueError("invalid filename")
    # Windows drive-relative names such as "C:foo"
    if len(filename) >= 2 and filename[1] == ":":
        raise ValueError("invalid filename")

    base = os.path.realpath(base_dir)
    # realpath resolves symlinks (including a symlink at the final component)
    path = os.path.realpath(os.path.join(base, filename))

    if os.path.commonpath([base, path]) != base or path == base:
        raise ValueError("filename escapes upload directory")

    return os.path.join(base, filename)
