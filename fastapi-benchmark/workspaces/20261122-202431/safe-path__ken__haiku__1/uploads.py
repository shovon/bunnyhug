import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    The filename must be a single plain path component: no separators
    (either slash), no NUL, not empty, not "." or "..". Anything else
    raises ValueError rather than being silently rewritten.
    """
    if not filename or filename in (".", ".."):
        raise ValueError("invalid upload filename: %r" % (filename,))
    if "\x00" in filename or "/" in filename or "\\" in filename:
        raise ValueError("invalid upload filename: %r" % (filename,))
    return os.path.join(base_dir, filename)
