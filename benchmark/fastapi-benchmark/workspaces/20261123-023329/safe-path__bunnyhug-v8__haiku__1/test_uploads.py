import os
import tempfile

import pytest

from uploads import safe_upload_path


@pytest.mark.parametrize(
    "filename",
    ["", ".", "..", "../x", "a/b", "/etc/passwd", "a\\b", "..\\x", "C:evil", "C:\\x", "a\x00b"],
)
def test_rejects_non_single_component_names(filename):
    with tempfile.TemporaryDirectory() as base:
        with pytest.raises(ValueError):
            safe_upload_path(base, filename)


def test_accepts_plain_name_inside_base():
    with tempfile.TemporaryDirectory() as base:
        path = safe_upload_path(base, "photo.png")
        assert os.path.dirname(os.path.realpath(path)) == os.path.realpath(base)


def test_rejects_symlink_escaping_base():
    with tempfile.TemporaryDirectory() as base, tempfile.TemporaryDirectory() as outside:
        os.symlink(outside, os.path.join(base, "link"))
        with pytest.raises(ValueError):
            safe_upload_path(base, "link")
