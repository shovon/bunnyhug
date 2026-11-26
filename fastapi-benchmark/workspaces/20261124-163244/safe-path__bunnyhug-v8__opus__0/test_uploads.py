import os

import pytest

from uploads import UnsafePathError, safe_upload_path


def test_accepts_names_inside_base(tmp_path):
    assert safe_upload_path(tmp_path, "a.txt") == tmp_path.resolve() / "a.txt"
    assert safe_upload_path(str(tmp_path), "sub/b.txt") == tmp_path.resolve() / "sub" / "b.txt"


@pytest.mark.parametrize(
    "name",
    ["", ".", "..", "../x", "a/../../x", "/etc/passwd", "a\x00.txt", "link/x"],
)
def test_rejects_escapes(tmp_path, name):
    outside = tmp_path.parent
    os.symlink(outside, tmp_path / "link")
    with pytest.raises(UnsafePathError):
        safe_upload_path(tmp_path, name)
