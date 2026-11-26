import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Keeps only the final path component (so "../x", "/etc/x" and "a\\b" are
    reduced to their last part) and raises ValueError if nothing usable is left
    or the resolved path would still land outside base_dir (e.g. via a symlink).
    """
    name = os.path.basename(filename.replace("\\", "/"))
    if name in ("", ".", "..") or "\x00" in name:
        raise ValueError(f"invalid upload filename: {filename!r}")

    path = os.path.join(base_dir, name)
    if os.path.dirname(os.path.realpath(path)) != os.path.realpath(base_dir):
        raise ValueError(f"upload path escapes base directory: {filename!r}")
    return path
