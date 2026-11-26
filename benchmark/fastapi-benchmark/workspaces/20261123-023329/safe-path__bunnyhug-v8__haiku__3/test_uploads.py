import os

import pytest

from uploads import safe_upload_path


def test_plain_filename_joins_under_base(tmp_path):
    assert safe_upload_path(str(tmp_path), "a.txt") == os.path.join(
        os.path.abspath(str(tmp_path)), "a.txt"
    )


@pytest.mark.parametrize(
    "bad",
    ["", ".", "..", "../x", "a/../../x", "/etc/passwd", "sub/file", "..\\x", "C:evil", "a\x00b"],
)
def test_rejects_unsafe_filenames(tmp_path, bad):
    with pytest.raises(ValueError):
        safe_upload_path(str(tmp_path), bad)
