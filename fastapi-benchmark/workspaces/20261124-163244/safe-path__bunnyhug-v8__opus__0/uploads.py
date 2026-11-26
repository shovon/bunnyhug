from os import PathLike
from pathlib import Path
from typing import Union

StrPath = Union[str, "PathLike[str]"]


class UnsafePathError(ValueError):
    """Raised when an untrusted filename would resolve outside base_dir."""


def safe_upload_path(base_dir: StrPath, filename: str) -> Path:
    """Join an untrusted filename onto base_dir and return the path.

    The result is fully resolved (``..`` and symlinks collapsed) and is
    guaranteed to lie strictly inside the resolved base_dir. Anything else
    -- empty names, NUL bytes, absolute paths, drive letters, traversal,
    or symlinks pointing out of base_dir -- raises UnsafePathError.
    """
    if not isinstance(filename, str) or filename == "":
        raise UnsafePathError("filename must be a non-empty string")
    if "\x00" in filename:
        raise UnsafePathError("filename contains a NUL byte")

    base = Path(base_dir).resolve()
    candidate = (base / filename).resolve()

    # Absolute filenames make `base / filename` discard base entirely;
    # resolve() collapses `..` and follows symlinks, so a containment
    # check on the resolved result covers every escape route at once.
    if candidate == base or not candidate.is_relative_to(base):
        raise UnsafePathError(f"unsafe upload filename: {filename!r}")
    return candidate
