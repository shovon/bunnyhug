import os


class UnsafeFilenameError(ValueError):
    """Raised when an untrusted filename would escape base_dir."""


def safe_upload_path(base_dir: str | os.PathLike[str], filename: str) -> str:
    """Join an untrusted filename onto base_dir and return the path.

    The result is fully resolved (symlinks included) and guaranteed to lie
    strictly inside base_dir. Anything else raises UnsafeFilenameError.
    """
    if not isinstance(filename, str) or not filename:
        raise UnsafeFilenameError("filename must be a non-empty string")
    if "\x00" in filename:
        raise UnsafeFilenameError("filename contains a null byte")
    # Treat backslashes as separators everywhere so Windows-style traversal
    # ("..\\..\\etc") can't slip past on POSIX and land later on Windows.
    normalized = filename.replace("\\", "/")
    if os.path.isabs(normalized) or os.path.splitdrive(normalized)[0]:
        raise UnsafeFilenameError("filename must be relative")

    base = os.path.realpath(base_dir)
    candidate = os.path.realpath(os.path.join(base, normalized))

    if candidate == base or os.path.commonpath([base, candidate]) != base:
        raise UnsafeFilenameError("filename escapes the upload directory")
    return candidate
