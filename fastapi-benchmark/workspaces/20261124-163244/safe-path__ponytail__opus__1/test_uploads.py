import os

import pytest

from uploads import safe_upload_path


def test_normal_names(tmp_path):
    base = os.path.realpath(tmp_path)
    assert safe_upload_path(tmp_path, "a.txt") == os.path.join(base, "a.txt")
    assert safe_upload_path(tmp_path, "sub/a.txt") == os.path.join(base, "sub", "a.txt")


@pytest.mark.parametrize("name", [
    "../evil", "a/../../evil", "/etc/passwd", "", ".", "a\x00b", "../" + "x",
])
def test_rejects_escapes(tmp_path, name):
    with pytest.raises(ValueError):
        safe_upload_path(tmp_path, name)


def test_rejects_sibling_prefix(tmp_path):
    (tmp_path / "up").mkdir()
    with pytest.raises(ValueError):
        safe_upload_path(tmp_path / "up", "../up2/x")


def test_rejects_symlink_escape(tmp_path):
    base = tmp_path / "up"
    base.mkdir()
    (base / "link").symlink_to(tmp_path)
    with pytest.raises(ValueError):
        safe_upload_path(base, "link/x")
