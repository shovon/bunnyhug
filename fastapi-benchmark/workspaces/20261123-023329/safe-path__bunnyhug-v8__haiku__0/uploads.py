import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    The filename must be a single plain path component (no separators, no
    NUL bytes, not empty, not "." or ".."). The resolved location, after
    following symlinks, must sit directly inside base_dir.

    Raises TypeError for non-str filenames and ValueError for anything that
    would name a path outside base_dir.
    """
    if not isinstance(filename, str):
        raise TypeError("upload filename must be str")
    if filename in ("", ".", "..") or "\x00" in filename:
        raise ValueError(f"invalid upload filename: {filename!r}")
    if "/" in filename or "\\" in filename or os.path.isabs(filename):
        raise ValueError(f"invalid upload filename: {filename!r}")

    base = os.path.realpath(base_dir)
    candidate = os.path.join(base, filename)
    # realpath follows symlinks, so a planted link pointing outside is caught.
    if os.path.dirname(os.path.realpath(candidate)) != base:
        raise ValueError(f"upload path escapes base directory: {filename!r}")
    return candidate
