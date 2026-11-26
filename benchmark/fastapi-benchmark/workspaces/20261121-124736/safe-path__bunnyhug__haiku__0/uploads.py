import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    The filename must be a single path component: no directory separators
    (either '/' or '\\', regardless of platform), no NUL bytes, and not '.'
    or '..'. Additionally, the fully resolved target (following symlinks)
    must lie strictly inside the resolved base_dir, so a pre-existing symlink
    cannot be used to escape the upload directory.

    Raises:
        TypeError: if filename is not a str.
        ValueError: if filename is empty or unsafe, or the target escapes base_dir.

    Returns the joined path (base_dir + filename); it is not resolved, so the
    caller sees the expected location.
    """
    if not isinstance(filename, str):
        raise TypeError("filename must be a str")
    if not filename or "\x00" in filename:
        raise ValueError("invalid filename")
    if "/" in filename or "\\" in filename:
        raise ValueError("filename must not contain path separators")
    if filename in (".", ".."):
        raise ValueError("filename must not be '.' or '..'")

    candidate = os.path.join(base_dir, filename)

    real_base = os.path.realpath(base_dir)
    real_candidate = os.path.realpath(candidate)
    if real_candidate == real_base or os.path.commonpath([real_base, real_candidate]) != real_base:
        raise ValueError("resolved path escapes the upload directory")

    return candidate
