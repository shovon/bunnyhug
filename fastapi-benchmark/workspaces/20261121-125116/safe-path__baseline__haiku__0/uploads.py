import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    The filename must be a single path component: no directory separators
    (either "/" or "\\"), no drive prefix, no NUL bytes, and not "." or "..".
    As defense in depth, the fully resolved path (following symlinks) must
    also lie strictly inside base_dir, so a pre-existing symlink in the upload
    directory cannot redirect the write elsewhere.

    Raises ValueError if the filename is unsafe.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("filename must be a non-empty string")
    if "\x00" in filename:
        raise ValueError("filename contains a NUL byte")
    if "/" in filename or "\\" in filename:
        raise ValueError("filename must not contain path separators")
    if os.path.splitdrive(filename)[0]:
        raise ValueError("filename must not contain a drive prefix")
    if filename in (".", ".."):
        raise ValueError("filename must not be '.' or '..'")

    joined = os.path.join(base_dir, filename)

    base_real = os.path.realpath(base_dir)
    target_real = os.path.realpath(joined)
    if os.path.commonpath([base_real, target_real]) != base_real or target_real == base_real:
        raise ValueError("resolved path escapes the upload directory")

    return joined
