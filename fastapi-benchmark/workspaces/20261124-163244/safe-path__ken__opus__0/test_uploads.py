import os
import tempfile

from uploads import safe_upload_path


def _rejects(base, name):
    try:
        safe_upload_path(base, name)
    except ValueError:
        return True
    return False


def test_safe_upload_path():
    with tempfile.TemporaryDirectory() as d:
        base = os.path.realpath(d)
        os.mkdir(os.path.join(base, "sub"))
        outside = tempfile.mkdtemp()
        os.symlink(outside, os.path.join(base, "link"))

        assert safe_upload_path(base, "a.txt") == os.path.join(base, "a.txt")
        assert safe_upload_path(base, "sub/a.txt") == os.path.join(base, "sub", "a.txt")
        assert safe_upload_path(base, "sub/../a.txt") == os.path.join(base, "a.txt")

        for bad in ["", ".", "..", "../x", "sub/../../x", "/etc/passwd",
                    "a\0b", "link/x", base + "x/evil", None]:
            assert _rejects(base, bad), bad

        # sibling dir sharing base's prefix must not pass a naive startswith
        assert _rejects(base, "../" + os.path.basename(base) + "x/evil")
        os.rmdir(outside)


if __name__ == "__main__":
    test_safe_upload_path()
    print("ok")
