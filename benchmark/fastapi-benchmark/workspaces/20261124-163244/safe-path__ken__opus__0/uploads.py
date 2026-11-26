import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would land outside base_dir
    (absolute paths, '..' traversal, symlinks pointing out, NUL bytes,
    or a name that resolves to base_dir itself).
    """
    if not isinstance(filename, str) or not filename or "\0" in filename:
        raise ValueError("invalid filename")

    base = os.path.realpath(base_dir)
    path = os.path.realpath(os.path.join(base, filename))

    # realpath collapses '..' and follows symlinks; whatever is left must
    # sit strictly under base. An absolute filename makes join discard
    # base, so it fails here too.
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("filename escapes upload directory")
    return path
