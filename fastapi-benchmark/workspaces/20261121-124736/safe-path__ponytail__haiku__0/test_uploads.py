import os
import pytest

from uploads import safe_upload_path

BASE = "/srv/uploads"


def test_plain_name_joins_base():
    assert safe_upload_path(BASE, "a.txt") == os.path.join(BASE, "a.txt")


def test_subdir_name_inside_base_ok():
    assert safe_upload_path(BASE, "sub/a.txt") == os.path.join(BASE, "sub", "a.txt")


@pytest.mark.parametrize("name", [
    "../secret",
    "../../etc/passwd",
    "sub/../../escape",
    "/etc/passwd",
    "..",
    ".",
    "",
    "a\x00b",
])
def test_escaping_or_invalid_names_rejected(name):
    with pytest.raises(ValueError):
        safe_upload_path(BASE, name)
