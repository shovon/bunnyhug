import os

import pytest

from uploads import safe_upload_path


def test_plain_filename_is_joined(tmp_path):
    result = safe_upload_path(str(tmp_path), "photo.png")
    assert result == os.path.join(str(tmp_path), "photo.png")


def test_filename_with_dots_inside_is_allowed(tmp_path):
    result = safe_upload_path(str(tmp_path), "archive.tar.gz")
    assert result == os.path.join(str(tmp_path), "archive.tar.gz")


@pytest.mark.parametrize(
    "filename",
    [
        "../secret.txt",
        "..",
        ".",
        "a/../../secret.txt",
        "sub/file.txt",
        "/etc/passwd",
        "..\\secret.txt",
        "sub\\file.txt",
        "C:\\Windows\\x",
        "C:evil",
        "",
        "bad\x00name.txt",
    ],
)
def test_unsafe_filenames_are_rejected(tmp_path, filename):
    with pytest.raises(ValueError):
        safe_upload_path(str(tmp_path), filename)


def test_non_string_filename_is_rejected(tmp_path):
    with pytest.raises(ValueError):
        safe_upload_path(str(tmp_path), None)


def test_symlink_pointing_outside_base_is_rejected(tmp_path):
    base = tmp_path / "uploads"
    outside = tmp_path / "outside"
    base.mkdir()
    outside.mkdir()
    (base / "link").symlink_to(outside, target_is_directory=True)

    with pytest.raises(ValueError):
        safe_upload_path(str(base), "link")


def test_symlink_inside_base_is_allowed(tmp_path):
    base = tmp_path / "uploads"
    target = base / "real"
    base.mkdir()
    target.mkdir()
    (base / "alias").symlink_to(target, target_is_directory=True)

    result = safe_upload_path(str(base), "alias")
    assert result == os.path.join(str(base), "alias")
