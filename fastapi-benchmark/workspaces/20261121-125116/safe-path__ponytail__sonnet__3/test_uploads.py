import os

import pytest

from uploads import safe_upload_path


def test_ok(tmp_path):
    base = os.path.realpath(tmp_path)
    assert safe_upload_path(tmp_path, "a.txt") == os.path.join(base, "a.txt")
    assert safe_upload_path(tmp_path, "sub/../a.txt") == os.path.join(base, "a.txt")


@pytest.mark.parametrize("name", ["", "../x", "a/../../x", "/etc/passwd", "a\0b", ".", ".."])
def test_rejected(tmp_path, name):
    with pytest.raises(ValueError):
        safe_upload_path(tmp_path, name)


def test_symlink_escape(tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    base = tmp_path / "base"
    base.mkdir()
    os.symlink(outside, base / "link")
    with pytest.raises(ValueError):
        safe_upload_path(base, "link/x")
