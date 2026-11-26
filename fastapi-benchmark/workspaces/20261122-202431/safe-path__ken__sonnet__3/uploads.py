import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would fall outside base_dir (via "..",
    an absolute path, or a symlink) or if filename is empty or has a NUL.
    Subdirectories inside base_dir are allowed.
    """
    if not isinstance(filename, str) or not filename or "\0" in filename:
        raise ValueError("invalid filename")
    # Treat backslash as a separator too, so "..\\x" is caught on any platform.
    filename = filename.replace("\\", "/")
    base = os.path.realpath(base_dir)
    # os.path.join discards base for absolute names; the containment check below rejects that.
    path = os.path.realpath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("filename escapes base directory")
    return path
