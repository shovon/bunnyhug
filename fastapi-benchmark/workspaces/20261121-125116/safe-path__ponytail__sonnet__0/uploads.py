import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would fall outside base_dir.
    """
    if not filename or "\x00" in filename:
        raise ValueError("invalid filename")
    base = os.path.realpath(base_dir)
    # realpath also resolves symlinks, so a link inside base_dir can't escape it.
    path = os.path.realpath(os.path.join(base, filename))
    # Absolute filenames make join discard base; the prefix check rejects them too.
    if os.path.commonpath([base, path]) != base or path == base:
        raise ValueError("filename escapes base directory")
    return path


if __name__ == "__main__":
    import tempfile

    d = tempfile.mkdtemp()
    assert safe_upload_path(d, "a.txt") == os.path.join(os.path.realpath(d), "a.txt")
    for bad in ["../x", "/etc/passwd", "a/../../x", "", ".", "a\x00b"]:
        try:
            safe_upload_path(d, bad)
        except ValueError:
            continue
        raise AssertionError(bad)
