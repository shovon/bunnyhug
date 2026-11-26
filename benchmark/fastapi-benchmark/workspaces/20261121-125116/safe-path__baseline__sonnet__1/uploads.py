import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is empty, contains NUL bytes, is
    absolute, or would resolve outside base_dir (via "..", symlinks, etc.).
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat backslashes as separators too, so Windows-style traversal
    # ("..\\..\\x") is rejected regardless of platform.
    normalized = filename.replace("\\", "/")
    if normalized.startswith("/") or os.path.isabs(filename):
        raise ValueError("absolute paths are not allowed")
    # Drive-letter style paths such as "C:foo".
    if len(normalized) >= 2 and normalized[1] == ":" and normalized[0].isalpha():
        raise ValueError("invalid filename")
    if ".." in normalized.split("/"):
        raise ValueError("path traversal is not allowed")

    base = os.path.realpath(base_dir)
    # realpath resolves symlinks, so a symlink inside base_dir pointing
    # elsewhere is caught by the containment check below.
    path = os.path.realpath(os.path.join(base, filename))

    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("path escapes base directory")

    return path
