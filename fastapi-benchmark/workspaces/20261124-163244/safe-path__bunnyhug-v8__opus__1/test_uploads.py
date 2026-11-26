import os

import pytest

from uploads import UnsafeFilenameError, safe_upload_path


def test_accepts_plain_name(tmp_path):
    assert safe_upload_path(tmp_path, "a.txt") == os.path.join(
        os.path.realpath(tmp_path), "a.txt"
    )


@pytest.mark.parametrize(
    "name",
    ["", ".", "..", "../x", "a/../../x", "/etc/passwd", "..\\x", "a\x00b"],
)
def test_rejects_escape(tmp_path, name):
    with pytest.raises(UnsafeFilenameError):
        safe_upload_path(tmp_path, name)


def test_rejects_symlink_escape(tmp_path):
    base = tmp_path / "base"
    base.mkdir()
    (base / "link").symlink_to(tmp_path)
    with pytest.raises(UnsafeFilenameError):
        safe_upload_path(base, "link/x")
