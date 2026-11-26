import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Directory parts (either separator style) are stripped, so the result is
    always a direct child of base_dir. Names that reduce to nothing, "." or
    "..", or contain a NUL byte raise ValueError.
    """
    # Strip directory parts for both "/" and "\" so Windows-style paths can't escape.
    name = str(filename).replace("\\", "/").rsplit("/", 1)[-1]
    if name in ("", ".", "..") or "\x00" in name:
        raise ValueError(f"unsafe upload filename: {filename!r}")
    return os.path.join(base_dir, name)
