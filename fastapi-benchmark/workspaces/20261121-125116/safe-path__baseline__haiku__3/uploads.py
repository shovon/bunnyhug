import os
from pathlib import PureWindowsPath


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    ``filename`` comes from a web request and is treated as hostile. Raises
    ValueError if it is empty, contains a NUL byte, is absolute (POSIX or
    Windows drive/UNC form), or would resolve to a location outside base_dir,
    including via ``..`` segments or symlinks already present in base_dir.

    The returned path is the fully resolved location that was validated, so
    callers open exactly what was checked.
    """
    if not filename or "\x00" in filename:
        raise ValueError("invalid filename")

    windows_path = PureWindowsPath(filename)
    if os.path.isabs(filename) or windows_path.is_absolute() or windows_path.drive:
        raise ValueError("absolute paths are not allowed")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, filename))

    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes upload directory")

    return candidate
