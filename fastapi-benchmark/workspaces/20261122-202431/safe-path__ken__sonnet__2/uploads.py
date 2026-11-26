import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would be outside base_dir (absolute
    filename, "..", symlink escape), is base_dir itself, or the name is
    empty or contains a NUL byte.
    """
    if not filename or "\0" in filename:
        raise ValueError("invalid filename")
    # Backslash is a separator on Windows clients/servers; refuse it everywhere.
    if "\\" in filename:
        raise ValueError("invalid filename")

    base = os.path.realpath(base_dir)
    # realpath resolves symlinks and "..", so containment is checked on the
    # real location. An absolute filename makes join discard base; the
    # containment check below rejects it.
    path = os.path.realpath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("path escapes upload directory")
    return path
