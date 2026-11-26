import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would fall outside base_dir (absolute
    names, ".." segments), is base_dir itself, or the name has a NUL byte.
    """
    if "\x00" in filename:
        raise ValueError("invalid upload filename")
    base = os.path.abspath(base_dir)
    # shortcut: lexical check only, symlinks inside base_dir are not resolved; upgrade if uploads can create symlinks
    path = os.path.abspath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError(f"upload filename escapes base directory: {filename!r}")
    return path
