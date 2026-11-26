import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would land outside base_dir (absolute
    paths, "..", symlinks pointing out) or is base_dir itself.
    """
    base = os.path.realpath(base_dir)
    path = os.path.join(base_dir, filename)
    resolved = os.path.realpath(path)
    if resolved == base or os.path.commonpath([base, resolved]) != base:
        raise ValueError("unsafe upload filename: %r" % (filename,))
    return path
