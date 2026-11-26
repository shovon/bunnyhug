import os
import pytest

from uploads import safe_upload_path

BASE = os.path.join("srv", "uploads")


def test_plain_name_is_joined():
    assert safe_upload_path(BASE, "photo.png") == os.path.join(BASE, "photo.png")


@pytest.mark.parametrize("filename", [
    "../../etc/passwd",
    "/etc/passwd",
    "..\\..\\windows\\system.ini",
    "C:\\evil\\x.exe",
    "sub/dir/file.txt",
])
def test_traversal_is_stripped_to_direct_child(filename):
    result = safe_upload_path(BASE, filename)
    assert os.path.dirname(result) == BASE
    assert os.path.basename(result) == os.path.basename(filename.replace("\\", "/"))


@pytest.mark.parametrize("filename", ["", ".", "..", "../", "a/..", "x\x00y.txt"])
def test_unsafe_names_raise(filename):
    if "\x00" in filename:
        with pytest.raises(ValueError):
            safe_upload_path(BASE, filename)
        return
    with pytest.raises(ValueError):
        safe_upload_path(BASE, filename)
