import os

import pytest

from uploads import UnsafePathError, safe_upload_path


@pytest.fixture
def base(tmp_path):
    d = tmp_path / "uploads"
    d.mkdir()
    return str(d)


def real(p):
    return os.path.realpath(p)


def test_plain_filename(base):
    assert safe_upload_path(base, "photo.png") == os.path.join(real(base), "photo.png")


def test_subdirectory_allowed(base):
    assert safe_upload_path(base, "a/b.txt") == os.path.join(real(base), "a", "b.txt")


def test_internal_dotdot_that_stays_inside(base):
    assert safe_upload_path(base, "a/../b.txt") == os.path.join(real(base), "b.txt")


def test_relative_base_dir(base, monkeypatch):
    monkeypatch.chdir(os.path.dirname(base))
    assert safe_upload_path("uploads", "x") == os.path.join(real(base), "x")


@pytest.mark.parametrize(
    "name",
    [
        "",
        ".",
        "./",
        "..",
        "../secret",
        "../../etc/passwd",
        "a/../../secret",
        "/etc/passwd",
        "//etc/passwd",
        "evil\x00.png",
    ],
)
def test_rejects_unsafe(base, name):
    with pytest.raises(UnsafePathError):
        safe_upload_path(base, name)


def test_rejects_sibling_with_shared_prefix(base):
    os.mkdir(base + "-evil")
    with pytest.raises(UnsafePathError):
        safe_upload_path(base, "../uploads-evil/x")


def test_rejects_symlink_escape(base, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    os.symlink(outside, os.path.join(base, "link"))
    with pytest.raises(UnsafePathError):
        safe_upload_path(base, "link/x")


def test_rejects_non_string(base):
    with pytest.raises(UnsafePathError):
        safe_upload_path(base, b"x")


def test_error_is_value_error(base):
    with pytest.raises(ValueError):
        safe_upload_path(base, "../x")
