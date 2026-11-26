import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = os.path.join(self._tmp.name, "uploads")
        os.mkdir(self.base)
        self.outside = os.path.join(self._tmp.name, "outside")
        os.mkdir(self.outside)

    def tearDown(self):
        self._tmp.cleanup()

    def test_simple_filename(self):
        self.assertEqual(
            safe_upload_path(self.base, "photo.png"),
            os.path.join(self.base, "photo.png"),
        )

    def test_filename_with_dots_inside_is_allowed(self):
        self.assertEqual(
            safe_upload_path(self.base, "archive..tar.gz"),
            os.path.join(self.base, "archive..tar.gz"),
        )

    def test_rejects_parent_traversal(self):
        for name in ("..", "../evil.txt", "../../etc/passwd"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_absolute_paths(self):
        for name in ("/etc/passwd", "/tmp/x"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_backslash_separators(self):
        for name in ("..\\evil.txt", "sub\\file.txt", "\\\\server\\share"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_subdirectory_paths(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "sub/file.txt")

    def test_rejects_drive_prefix(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "C:evil.txt")

    def test_rejects_dot_and_empty(self):
        for name in (".", "", None):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_nul_byte(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "file.txt\x00.png")

    def test_rejects_symlink_escaping_base(self):
        target = os.path.join(self.outside, "secret.txt")
        with open(target, "w") as f:
            f.write("x")
        link = os.path.join(self.base, "link.txt")
        os.symlink(target, link)
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link.txt")

    def test_allows_symlink_staying_inside_base(self):
        inside = os.path.join(self.base, "real.txt")
        with open(inside, "w") as f:
            f.write("x")
        os.symlink(inside, os.path.join(self.base, "alias.txt"))
        self.assertEqual(
            safe_upload_path(self.base, "alias.txt"),
            os.path.join(self.base, "alias.txt"),
        )


if __name__ == "__main__":
    unittest.main()
