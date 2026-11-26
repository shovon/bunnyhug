import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    ``filename`` comes from web requests, so it is treated as hostile. The
    result is guaranteed to be a path strictly inside ``base_dir``:

    * absolute paths (which would make ``os.path.join`` discard ``base_dir``)
      are rejected,
    * ``..`` traversal is rejected,
    * symlinks that lead outside ``base_dir`` are rejected (both ``base_dir``
      and the candidate are resolved with ``realpath`` before comparing),
    * empty names, NUL bytes, and names that resolve to ``base_dir`` itself
      are rejected.

    Raises ``ValueError`` if the filename is unsafe.
    """
    if not isinstance(filename, str) or not filename:
        raise ValueError("filename must be a non-empty string")
    if "\x00" in filename:
        raise ValueError("filename contains a NUL byte")

    # Reject absolute paths outright, including ones that only look absolute
    # on another platform (e.g. "\\server\share" or "C:foo" on Windows).
    if os.path.isabs(filename) or filename.startswith(("/", "\\")):
        raise ValueError("filename must be relative")
    if os.path.splitdrive(filename)[0]:
        raise ValueError("filename must not contain a drive")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, filename))

    try:
        inside = os.path.commonpath([base, candidate]) == base
    except ValueError:
        # Raised when the paths are on different drives (Windows).
        inside = False

    if not inside or candidate == base:
        raise ValueError("filename escapes the upload directory")

    return candidate
