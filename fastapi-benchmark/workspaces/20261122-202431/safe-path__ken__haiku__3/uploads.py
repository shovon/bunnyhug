import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    filename must be a bare name: no separators, NUL, drive, or '.'/'..'.
    The resolved path must also stay inside base_dir (catches symlinks).
    Raises ValueError otherwise.
    """
    if not isinstance(filename, str) or filename in ("", ".", ".."):
        raise ValueError("bad upload filename")
    if "\x00" in filename or "/" in filename or "\\" in filename:
        raise ValueError("bad upload filename")
    if os.path.splitdrive(filename)[0]:
        raise ValueError("bad upload filename")

    path = os.path.join(base_dir, filename)
    base = os.path.realpath(base_dir)
    if os.path.commonpath([base, os.path.realpath(path)]) != base:
        raise ValueError("upload path escapes base_dir")
    return path
