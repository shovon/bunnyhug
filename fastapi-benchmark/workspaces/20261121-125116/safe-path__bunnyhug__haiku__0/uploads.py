import os


def _reject(filename, reason):
    raise ValueError(f"unsafe upload filename {filename!r}: {reason}")


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    The filename must be a single plain path component: non-empty, no NUL
    bytes, no path separators ('/' or '\\'), no drive or absolute prefix, and
    not '.' or '..'. As a final guard, the fully resolved path (following
    symlinks) must lie inside base_dir.

    Raises ValueError if the filename is unsafe.
    """
    if not isinstance(filename, str) or not filename:
        _reject(filename, "must be a non-empty string")
    if "\x00" in filename:
        _reject(filename, "contains a NUL byte")
    if "/" in filename or "\\" in filename:
        _reject(filename, "contains a path separator")
    if filename in (".", ".."):
        _reject(filename, "is a relative directory reference")
    if os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        _reject(filename, "is absolute or has a drive prefix")

    base = os.path.realpath(base_dir)
    resolved = os.path.realpath(os.path.join(base, filename))
    if os.path.commonpath([base, resolved]) != base or resolved == base:
        _reject(filename, "resolves outside the upload directory")

    return os.path.join(base_dir, filename)
