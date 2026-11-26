import os
import tempfile

import pytest

from uploads import safe_upload_path


@pytest.fixture
def base():
    with tempfile.TemporaryDirectory() as d:
        yield os.path.realpath(d)


def test_plain_name(base):
    assert safe_upload_path(base, "a.txt") == os.path.join(base, "a.txt")


def test_subdir_ok(base):
    assert safe_upload_path(base, "x/a.txt") == os.path.join(base, "x", "a.txt")


def test_inner_dotdot_that_stays_inside(base):
    assert safe_upload_path(base, "x/../a.txt") == os.path.join(base, "a.txt")


@pytest.mark.parametrize("bad", [
    "", ".", "..", "../a.txt", "x/../../a.txt", "/etc/passwd",
    "a\0.txt",
])
def test_rejects(base, bad):
    with pytest.raises(ValueError):
        safe_upload_path(base, bad)


def test_sibling_prefix_dir(base):
    # base + "-evil" shares a string prefix with base but is outside it
    name = "../" + os.path.basename(base) + "-evil/a.txt"
    with pytest.raises(ValueError):
        safe_upload_path(base, name)


def test_symlink_escape(base):
    os.symlink("/", os.path.join(base, "link"))
    with pytest.raises(ValueError):
        safe_upload_path(base, "link/etc/passwd")
