import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is not a plain relative path that stays
    inside base_dir (absolute paths, drive letters, "..", NUL bytes, or
    symlinks escaping base_dir).
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("invalid filename")
    if "\x00" in filename:
        raise ValueError("invalid filename")

    # Treat both separators as separators, regardless of host OS.
    normalized = filename.replace("\\", "/")
    if normalized.startswith("/") or (len(normalized) > 1 and normalized[1] == ":"):
        raise ValueError("absolute paths are not allowed")
    parts = normalized.split("/")
    if any(p == ".." for p in parts):
        raise ValueError("path traversal is not allowed")
    parts = [p for p in parts if p not in ("", ".")]
    if not parts:
        raise ValueError("invalid filename")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, *parts))
    if os.path.commonpath([base, candidate]) != base or candidate == base:
        raise ValueError("path escapes base directory")
    return candidate
