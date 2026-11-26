import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would land outside base_dir
    (via "..", absolute paths, or symlinks) or is base_dir itself.
    """
    if not filename or "\0" in filename:
        raise ValueError("invalid filename")
    base = os.path.realpath(base_dir)
    # realpath resolves "..", absolute overrides from join, and existing symlinks
    path = os.path.realpath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("filename escapes upload directory")
    return path
