import os

import pytest

from uploads import safe_upload_path


@pytest.fixture
def base(tmp_path):
    d = tmp_path / "uploads"
    d.mkdir()
    return str(d)


def test_simple_filename(base):
    assert safe_upload_path(base, "a.txt") == os.path.join(os.path.realpath(base), "a.txt")


def test_subdirectory_allowed(base):
    result = safe_upload_path(base, "sub/a.txt")
    assert result == os.path.join(os.path.realpath(base), "sub", "a.txt")


def test_internal_dotdot_that_stays_inside(base):
    result = safe_upload_path(base, "sub/../a.txt")
    assert result == os.path.join(os.path.realpath(base), "a.txt")


@pytest.mark.parametrize(
    "name",
    [
        "../secret",
        "../../etc/passwd",
        "sub/../../secret",
        "..\\..\\secret",
        "/etc/passwd",
        "\\etc\\passwd",
        "C:\\Windows\\system32",
        "",
        ".",
        "..",
        "a\x00.txt",
    ],
)
def test_rejects_unsafe(base, name):
    with pytest.raises(ValueError):
        safe_upload_path(base, name)


def test_rejects_sibling_with_common_prefix(tmp_path, base):
    (tmp_path / "uploads_evil").mkdir()
    with pytest.raises(ValueError):
        safe_upload_path(base, "../uploads_evil/x")


def test_rejects_symlink_escape(tmp_path, base):
    outside = tmp_path / "outside"
    outside.mkdir()
    os.symlink(outside, os.path.join(base, "link"))
    with pytest.raises(ValueError):
        safe_upload_path(base, "link/x.txt")


def test_rejects_non_string(base):
    with pytest.raises(ValueError):
        safe_upload_path(base, None)
