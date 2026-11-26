import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would fall outside base_dir.
    """
    if not filename or "\0" in filename:
        raise ValueError("invalid filename")
    base = os.path.realpath(base_dir)
    # realpath resolves "..", absolute filenames overriding the join, and symlinks
    path = os.path.realpath(os.path.join(base, filename))
    if os.path.dirname(path) != base:
        raise ValueError("filename escapes upload directory")
    return path


if __name__ == "__main__":
    import tempfile

    d = tempfile.mkdtemp()
    assert safe_upload_path(d, "a.txt") == os.path.join(os.path.realpath(d), "a.txt")
    for bad in ["../x", "/etc/passwd", "a/../../x", "sub/a.txt", "", ".", "..", "a\0b"]:
        try:
            safe_upload_path(d, bad)
        except ValueError:
            continue
        raise AssertionError(bad)
