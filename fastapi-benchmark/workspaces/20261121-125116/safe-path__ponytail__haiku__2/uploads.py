import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result resolves outside base_dir (via '..',
    an absolute filename, or a symlink) or onto base_dir itself.
    """
    base = os.path.realpath(base_dir)
    path = os.path.join(base_dir, filename)
    target = os.path.realpath(path)  # resolves symlinks, so escapes are caught
    if target == base or os.path.commonpath([base, target]) != base:
        raise ValueError(f"unsafe upload filename: {filename!r}")
    return path
