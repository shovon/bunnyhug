import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    The filename must be a single plain name: no path separators (/ or \\),
    no drive colon, no NUL, not "." or "..", not empty. Anything else raises
    ValueError, so the result always lies directly inside base_dir.
    """
    if not isinstance(filename, str) or filename in ("", ".", ".."):
        raise ValueError("invalid upload filename: %r" % (filename,))
    for bad in ("/", "\\", ":", "\x00"):
        if bad in filename:
            raise ValueError("invalid upload filename: %r" % (filename,))
    return os.path.join(base_dir, filename)
