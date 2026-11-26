import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = os.path.join(self._tmp.name, "uploads")
        os.mkdir(self.base)

    def tearDown(self):
        self._tmp.cleanup()

    def test_plain_filename_is_joined(self):
        path = safe_upload_path(self.base, "photo.jpg")
        self.assertEqual(path, os.path.join(self.base, "photo.jpg"))

    def test_rejects_parent_traversal(self):
        for name in ("..", "../secret.txt", "../../etc/passwd"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_absolute_paths(self):
        for name in ("/etc/passwd", "/tmp/x"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_backslash_separators(self):
        for name in ("..\\secret.txt", "dir\\file.txt", "\\\\server\\share"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_nul_byte(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "a.txt\x00.png")

    def test_rejects_dot_and_empty(self):
        for name in (".", "", None):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_symlink_pointing_outside(self):
        outside = os.path.join(self._tmp.name, "outside.txt")
        with open(outside, "w") as f:
            f.write("secret")
        link = os.path.join(self.base, "link.txt")
        try:
            os.symlink(outside, link)
        except (OSError, NotImplementedError):
            self.skipTest("symlinks not supported here")
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link.txt")


if __name__ == "__main__":
    unittest.main()
