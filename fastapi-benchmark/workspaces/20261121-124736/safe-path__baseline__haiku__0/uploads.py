import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    ``filename`` typically comes straight from a web request, so it is treated
    as hostile. Only a plain, single-component name is accepted: anything that
    could escape ``base_dir`` (separators, ``..``, absolute paths, drive
    prefixes, NUL bytes) raises ``ValueError`` rather than being silently
    rewritten, so the caller can reject the request.

    Returns the absolute path ``base_dir/filename``. Note this does not follow
    or inspect symlinks already present inside ``base_dir``.
    """
    if not isinstance(filename, str) or filename == "":
        raise ValueError("filename must be a non-empty string")
    if "\x00" in filename:
        raise ValueError("filename contains a NUL byte")
    if "/" in filename or "\\" in filename:
        raise ValueError("filename must not contain path separators")
    if filename in (".", ".."):
        raise ValueError("filename must not be '.' or '..'")
    if os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        raise ValueError("filename must not be absolute or carry a drive")

    base = os.path.abspath(base_dir)
    path = os.path.join(base, filename)

    # Defence in depth: the joined path must sit directly inside base.
    if os.path.dirname(path) != base:
        raise ValueError("filename resolves outside base_dir")
    return path
