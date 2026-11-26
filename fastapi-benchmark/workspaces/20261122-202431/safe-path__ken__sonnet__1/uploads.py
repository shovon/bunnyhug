import os


def safe_upload_path(base_dir, filename):
    """Join an untrusted filename onto base_dir and return the path.

    Raises ValueError if the result would fall outside base_dir (via "..",
    an absolute path, or a symlink) or if filename is empty or has a NUL.
    """
    if not filename or "\0" in filename:
        raise ValueError("invalid filename")
    # Backslash is a separator on Windows and a common smuggling vector;
    # treat it as one everywhere.
    filename = filename.replace("\\", "/")
    base = os.path.realpath(base_dir)
    # os.path.join discards base if filename is absolute; realpath + the
    # containment check below catches that.
    path = os.path.realpath(os.path.join(base, filename))
    if path == base or os.path.commonpath([base, path]) != base:
        raise ValueError("path escapes base directory")
    return path


if __name__ == "__main__":
    import tempfile

    with tempfile.TemporaryDirectory() as d:
        base = os.path.realpath(d)
        assert safe_upload_path(d, "a.txt") == os.path.join(base, "a.txt")
        assert safe_upload_path(d, "x/../a.txt") == os.path.join(base, "a.txt")
        assert safe_upload_path(d, "sub/a.txt") == os.path.join(base, "sub", "a.txt")
        os.symlink("/", os.path.join(base, "link"))
        for bad in ["../x", "/etc/passwd", "..", ".", "", "a\0b", "..\\x",
                    "sub/../../x", "link/etc/passwd"]:
            try:
                safe_upload_path(d, bad)
            except ValueError:
                continue
            raise AssertionError(bad)
    print("ok")
