import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError unless filename names exactly one entry directly
    inside base_dir. Symlinks are resolved before the check, so a link
    inside base_dir that points elsewhere is rejected too.
    """
    if not isinstance(filename, str):
        raise ValueError("upload filename must be a string")
    base = os.path.realpath(base_dir)
    real = os.path.realpath(os.path.join(base_dir, filename))
    if real == base or os.path.dirname(real) != base:
        raise ValueError("upload filename escapes upload directory")
    return os.path.join(base_dir, filename)
