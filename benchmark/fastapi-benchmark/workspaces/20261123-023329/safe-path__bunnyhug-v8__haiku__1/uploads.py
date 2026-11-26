import ntpath
import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    `filename` must be a single path component: no separators (POSIX or
    Windows), no drive prefix, no NUL bytes, and not "." or "..". The result
    must also resolve (following symlinks) to somewhere strictly inside
    base_dir. Raises ValueError otherwise.
    """
    if not isinstance(filename, str) or filename in ("", ".", ".."):
        raise ValueError(f"invalid upload filename: {filename!r}")
    if "\x00" in filename or "/" in filename or "\\" in filename:
        raise ValueError(f"invalid upload filename: {filename!r}")
    if ntpath.splitdrive(filename)[0] or os.path.isabs(filename):
        raise ValueError(f"invalid upload filename: {filename!r}")

    base = os.path.realpath(base_dir)
    path = os.path.join(base_dir, filename)
    resolved = os.path.realpath(path)
    if resolved == base or os.path.commonpath([base, resolved]) != base:
        raise ValueError(f"upload path escapes base directory: {filename!r}")
    return path
