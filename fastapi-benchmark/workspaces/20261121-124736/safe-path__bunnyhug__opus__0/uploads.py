import os


class UnsafePathError(ValueError):
    """Raised when an untrusted filename would escape the base directory."""


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    The returned path is absolute, has symlinks resolved, and is guaranteed
    to lie strictly inside the resolved ``base_dir``. Anything else (absolute
    paths, ``..`` traversal, symlink escapes, NUL bytes, empty names, or a
    name that resolves to ``base_dir`` itself) raises ``UnsafePathError``.
    """
    if not isinstance(filename, str):
        raise UnsafePathError("filename must be a string")
    if filename == "" or "\x00" in filename:
        raise UnsafePathError("filename is empty or contains NUL bytes")
    if os.path.isabs(filename) or os.path.splitdrive(filename)[0]:
        raise UnsafePathError("filename must be relative")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, filename))

    if os.path.commonpath([base, candidate]) != base or candidate == base:
        raise UnsafePathError("filename escapes the upload directory")

    return candidate
