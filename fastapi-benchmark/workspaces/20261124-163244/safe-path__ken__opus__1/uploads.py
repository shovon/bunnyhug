import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would land outside base_dir
    (via "..", an absolute path, a drive letter, or a symlink).
    """
    if not filename or "\0" in filename:
        raise ValueError("invalid filename")

    base = os.path.realpath(base_dir)
    path = os.path.realpath(os.path.join(base, filename))

    # realpath collapses ".." and follows symlinks; commonpath compares
    # whole components, so "/up" vs "/uploads" can't fool it.
    # commonpath raises ValueError itself on mixed drives (Windows).
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("filename escapes upload directory")
    return path
