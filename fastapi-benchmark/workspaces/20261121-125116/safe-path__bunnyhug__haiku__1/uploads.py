import os


def _is_single_component(filename):
    """True if filename names exactly one entry, with no separators or drive."""
    if not filename or "\x00" in filename:
        return False
    if "/" in filename or "\\" in filename or os.sep in filename:
        return False
    if filename in (".", ".."):
        return False
    if os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        return False
    return True


def _is_within(base_real, path_real):
    try:
        return os.path.commonpath([base_real, path_real]) == base_real
    except ValueError:
        # Different drives on Windows, or mixed absolute/relative paths.
        return False


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    The filename must be a single path component (no separators, no drive
    letters, no "." or ".."). Additionally, the fully resolved target,
    following any symlinks, must lie inside the resolved base_dir. Raises
    ValueError if either check fails, and TypeError for non-string input.
    """
    if not isinstance(filename, str):
        raise TypeError("filename must be a str")
    if not _is_single_component(filename):
        raise ValueError(f"invalid upload filename: {filename!r}")

    candidate = os.path.join(base_dir, filename)

    base_real = os.path.realpath(base_dir)
    candidate_real = os.path.realpath(candidate)
    if not _is_within(base_real, candidate_real) or candidate_real == base_real:
        raise ValueError(f"upload path escapes base directory: {filename!r}")

    return candidate
