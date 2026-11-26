import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would land outside base_dir.
    """
    if not filename or "\x00" in filename:
        raise ValueError("invalid filename")
    base = os.path.realpath(base_dir)
    # realpath resolves "..", absolute paths and symlinks before the containment check
    path = os.path.realpath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("filename escapes upload directory")
    return path
