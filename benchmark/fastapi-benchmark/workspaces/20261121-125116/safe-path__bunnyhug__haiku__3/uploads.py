import ntpath
import os


def _validate_filename(filename):
    """Raise ValueError unless filename is a bare, non-traversing file name.

    Rejects anything that could name a location other than a direct child of
    the base directory: path separators (both POSIX and Windows), NULs, drive
    prefixes, alternate-data-stream colons, and the '.'/'..' components.
    """
    if not isinstance(filename, str):
        raise ValueError("filename must be a string")
    if filename in ("", ".", ".."):
        raise ValueError(f"invalid filename: {filename!r}")
    for bad in ("/", "\\", "\x00", ":"):
        if bad in filename:
            raise ValueError(f"filename contains forbidden character {bad!r}")
    if ntpath.splitdrive(filename)[0] or ntpath.isabs(filename):
        raise ValueError("filename must not be absolute or carry a drive")


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the resulting path.

    The filename is validated first (see _validate_filename), so the result is
    always a direct child of base_dir. As defense in depth, the normalised
    result is also checked to live directly under the normalised base_dir.

    Raises ValueError if the filename is unsafe. Does not touch the filesystem.
    """
    _validate_filename(filename)
    path = os.path.join(base_dir, filename)
    if os.path.dirname(os.path.abspath(path)) != os.path.abspath(base_dir):
        raise ValueError("resolved upload path escapes base directory")
    return path
