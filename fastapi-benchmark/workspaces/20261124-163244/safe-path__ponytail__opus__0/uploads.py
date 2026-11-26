import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would escape base_dir (via "..",
    absolute paths, or symlinks) or would be base_dir itself.
    """
    base = os.path.realpath(base_dir)
    # realpath resolves "..", symlinks, and absolute filenames (which replace base in join)
    path = os.path.realpath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError(f"unsafe upload filename: {filename!r}")
    return path
