import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains a NUL byte, is
    absolute, or would resolve (including via symlinks) outside base_dir.
    """
    if not isinstance(filename, str) or not filename or "\x00" in filename:
        raise ValueError("invalid filename")
    if os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        raise ValueError("absolute filename not allowed")

    base = os.path.realpath(base_dir)
    path = os.path.realpath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("filename escapes upload directory")
    return path
