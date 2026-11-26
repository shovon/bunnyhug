import ntpath
import os


_RESERVED_NAMES = frozenset({"", ".", ".."})


def _validate_filename(filename):
    """Raise ValueError unless filename is a single, plain path component."""
    if not isinstance(filename, str):
        raise ValueError("filename must be a string")
    if filename in _RESERVED_NAMES:
        raise ValueError(f"invalid filename: {filename!r}")
    if "\x00" in filename:
        raise ValueError("filename contains a NUL byte")
    # Treat both separators as separators on every platform, so a name that
    # is harmless on POSIX cannot become a traversal on Windows.
    if "/" in filename or "\\" in filename:
        raise ValueError("filename must not contain path separators")
    if os.path.isabs(filename) or ntpath.splitdrive(filename)[0]:
        raise ValueError("filename must not be absolute or drive-qualified")


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    The filename must be a single path component (no separators, not absolute,
    not '.' or '..'). Anything else raises ValueError, so the returned path is
    always a direct child of base_dir.
    """
    _validate_filename(filename)

    # Defense in depth: confirm the normalized result really is a direct child
    # of the normalized base directory.
    base = os.path.abspath(base_dir)
    candidate = os.path.abspath(os.path.join(base, filename))
    if os.path.dirname(candidate) != base:
        raise ValueError("resolved path escapes base_dir")

    return os.path.join(base_dir, filename)
