import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would fall outside base_dir (traversal,
    absolute path, symlink escape) or if filename is empty or has a NUL byte.
    """
    if not filename or "\0" in filename:
        raise ValueError("invalid filename")
    base = os.path.realpath(base_dir)
    # realpath resolves "..", and symlinks that already exist on disk
    path = os.path.realpath(os.path.join(base, filename))
    if os.path.commonpath([base, path]) != base or path == base:
        raise ValueError("filename escapes upload directory")
    return path
