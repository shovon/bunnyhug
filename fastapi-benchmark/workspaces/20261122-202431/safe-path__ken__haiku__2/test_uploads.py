import os

from uploads import safe_upload_path

BASE = os.path.join(os.sep, "srv", "uploads")

# plain names join onto base_dir
assert safe_upload_path(BASE, "photo.png") == os.path.join(BASE, "photo.png")
assert safe_upload_path(BASE, "my file.tar.gz") == os.path.join(BASE, "my file.tar.gz")
assert safe_upload_path(BASE, "..foo") == os.path.join(BASE, "..foo")

# anything that could escape or name a non-file is rejected
bad_names = [
    "", ".", "..", "../etc/passwd", "a/b", "/etc/passwd", "..\\win.ini",
    "C:evil", "C:\\x", "\\\\server\\share", "name\x00.png",
]
for name in bad_names:
    try:
        safe_upload_path(BASE, name)
    except ValueError:
        pass
    else:
        raise AssertionError("accepted bad filename %r" % (name,))

# non-strings are rejected
for name in [None, 3, b"x.png"]:
    try:
        safe_upload_path(BASE, name)
    except ValueError:
        pass
    else:
        raise AssertionError("accepted non-str %r" % (name,))

print("ok")
