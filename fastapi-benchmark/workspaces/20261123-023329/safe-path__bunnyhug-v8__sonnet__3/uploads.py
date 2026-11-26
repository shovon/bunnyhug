import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains a NUL byte, is
    absolute, or would resolve (including via symlinks or "..") to anywhere
    outside base_dir. Subdirectories inside base_dir are allowed.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")
    # Treat backslash as a separator too, so Windows-style input can't sneak
    # traversal or drive/absolute paths past a POSIX check.
    normalized = filename.replace("\\", "/")
    if normalized.startswith("/") or os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        raise ValueError("absolute paths are not allowed")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, normalized))
    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes upload directory")
    return candidate
