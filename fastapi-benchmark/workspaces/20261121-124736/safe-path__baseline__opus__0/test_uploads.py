import os

import pytest

from uploads import safe_upload_path


@pytest.fixture
def base(tmp_path):
    d = tmp_path / "uploads"
    d.mkdir()
    return str(d)


def test_simple_filename(base):
    result = safe_upload_path(base, "photo.png")
    assert result == os.path.join(os.path.realpath(base), "photo.png")


def test_subdirectory_allowed(base):
    result = safe_upload_path(base, "a/b/c.txt")
    assert result == os.path.join(os.path.realpath(base), "a", "b", "c.txt")


def test_internal_dotdot_that_stays_inside(base):
    result = safe_upload_path(base, "a/../b.txt")
    assert result == os.path.join(os.path.realpath(base), "b.txt")


@pytest.mark.parametrize(
    "name",
    [
        "../secret",
        "../../etc/passwd",
        "a/../../secret",
        "..",
        ".",
        "",
        "   ",
        "/etc/passwd",
        "..\\..\\secret",
        "C:\\Windows\\system32",
        "C:foo",
        "foo\x00.png",
    ],
)
def test_rejects_malicious_names(base, name):
    with pytest.raises(ValueError):
        safe_upload_path(base, name)


def test_rejects_sibling_with_shared_prefix(base, tmp_path):
    (tmp_path / "uploads_evil").mkdir()
    with pytest.raises(ValueError):
        safe_upload_path(base, "../uploads_evil/x")


def test_rejects_symlink_escape(base, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    os.symlink(str(outside), os.path.join(base, "link"))
    with pytest.raises(ValueError):
        safe_upload_path(base, "link/file.txt")


def test_rejects_non_string(base):
    with pytest.raises(ValueError):
        safe_upload_path(base, None)
