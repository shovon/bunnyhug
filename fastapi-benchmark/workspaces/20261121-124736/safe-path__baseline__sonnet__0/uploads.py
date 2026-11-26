import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains a NUL byte, is
    absolute, or would resolve (including via ".." components or symlinks)
    to a location outside base_dir, or to base_dir itself.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat backslashes as separators too, so Windows-style traversal
    # ("..\\..\\x") and drive/absolute forms are caught on any platform.
    normalized = filename.replace("\\", "/")
    if normalized.startswith("/") or os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        raise ValueError("absolute paths are not allowed")
    if ".." in normalized.split("/"):
        raise ValueError("path traversal is not allowed")

    base = os.path.realpath(base_dir)
    # realpath resolves symlinks so a link inside base_dir can't escape it.
    candidate = os.path.realpath(os.path.join(base, filename))

    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise ValueError("path escapes upload directory")

    return candidate
