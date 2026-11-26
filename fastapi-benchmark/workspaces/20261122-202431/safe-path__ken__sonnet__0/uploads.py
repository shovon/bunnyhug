import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would not be strictly inside base_dir
    (absolute names, "..", symlink escapes, NUL bytes, empty names).
    """
    if not filename or "\0" in filename:
        raise ValueError("invalid filename")
    base = os.path.realpath(base_dir)
    # An absolute filename makes os.path.join discard base; the containment
    # check below rejects it. realpath also resolves symlinks and "..".
    path = os.path.realpath(os.path.join(base, filename))
    if not path.startswith(base.rstrip(os.sep) + os.sep):
        raise ValueError("path escapes base directory")
    return path
