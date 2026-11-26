import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    Raises ValueError if the filename could place the result outside base_dir
    (path separators, NUL bytes, drive prefixes, '.'/'..', empty names).
    This function does not touch the filesystem; symlinks already inside
    base_dir are not resolved.
    """
    if not isinstance(filename, str) or filename == "":
        raise ValueError("filename must be a non-empty string")
    if "\x00" in filename:
        raise ValueError("filename contains a NUL byte")
    if "/" in filename or "\\" in filename or ":" in filename:
        raise ValueError("filename must not contain path separators or drive markers")
    if filename in (".", ".."):
        raise ValueError("filename must not be '.' or '..'")

    base = os.path.abspath(base_dir)
    candidate = os.path.join(base, filename)

    # Belt and braces: confirm containment after joining.
    if os.path.commonpath([base, candidate]) != base or candidate == base:
        raise ValueError("resolved path escapes base_dir")
    return candidate
