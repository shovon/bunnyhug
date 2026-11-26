import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains a NUL byte, is
    absolute (POSIX, Windows drive, or UNC), contains a ".." component, or
    would resolve (including through symlinks) outside base_dir.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat both separators as separators, regardless of host OS.
    parts = filename.replace("\\", "/").split("/")
    if parts[0] == "" or (len(parts[0]) >= 2 and parts[0][1] == ":"):
        raise ValueError("absolute filenames are not allowed")
    if any(p == ".." for p in parts):
        raise ValueError("path traversal is not allowed")
    parts = [p for p in parts if p not in ("", ".")]
    if not parts:
        raise ValueError("invalid filename")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, *parts))
    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes base directory")
    return candidate
