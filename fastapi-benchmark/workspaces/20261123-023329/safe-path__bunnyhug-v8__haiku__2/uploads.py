import os


def _is_plain_name(name):
    """Rule: a filename is usable only as a single, non-special path component."""
    if not name or name in (".", ".."):
        return False
    if "\x00" in name or "/" in name or "\\" in name:
        return False
    if os.path.isabs(name) or os.path.splitdrive(name)[0]:
        return False
    return True


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the filename is not a single plain path component,
    or if the resolved location (following symlinks) would fall outside base_dir.
    """
    if not isinstance(filename, str):
        raise ValueError("filename must be a string")
    if not _is_plain_name(filename):
        raise ValueError(f"unsafe upload filename: {filename!r}")

    candidate = os.path.join(base_dir, filename)

    real_base = os.path.realpath(base_dir)
    real_candidate = os.path.realpath(candidate)
    if os.path.commonpath([real_base, real_candidate]) != real_base or real_candidate == real_base:
        raise ValueError(f"upload path escapes base directory: {filename!r}")

    return candidate
