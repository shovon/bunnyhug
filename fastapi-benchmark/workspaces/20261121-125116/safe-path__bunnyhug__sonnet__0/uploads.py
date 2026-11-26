import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is not a plain, non-empty name that
    resolves to a location strictly inside base_dir.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat both separator styles as separators, regardless of platform.
    parts = filename.replace("\\", "/").split("/")
    if filename.startswith(("/", "\\")) or os.path.isabs(filename):
        raise ValueError("absolute paths are not allowed")
    if len(parts[0]) == 2 and parts[0][1] == ":":  # drive-letter, e.g. C:
        raise ValueError("drive paths are not allowed")
    if any(p in ("", ".", "..") for p in parts):
        raise ValueError("invalid path component")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, *parts))

    # Containment check on resolved paths (also defeats symlink escapes).
    if os.path.commonpath([base, candidate]) != base or candidate == base:
        raise ValueError("path escapes base directory")

    return candidate
