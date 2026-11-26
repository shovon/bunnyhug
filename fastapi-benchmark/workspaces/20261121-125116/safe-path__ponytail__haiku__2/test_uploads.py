import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = self._tmp.name
        self.base = os.path.join(self.root, "uploads")
        os.mkdir(self.base)

    def tearDown(self):
        self._tmp.cleanup()

    def test_plain_filename_is_joined(self):
        self.assertEqual(
            safe_upload_path(self.base, "photo.png"),
            os.path.join(self.base, "photo.png"),
        )

    def test_subdirectory_inside_base_is_allowed(self):
        self.assertEqual(
            safe_upload_path(self.base, "a/b.txt"),
            os.path.join(self.base, "a/b.txt"),
        )

    def test_parent_traversal_is_rejected(self):
        for name in ("../secret", "a/../../secret", ".."):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_absolute_filename_is_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, os.path.join(self.root, "outside.txt"))

    def test_base_itself_is_rejected(self):
        for name in ("", "."):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_symlink_escape_is_rejected(self):
        outside = os.path.join(self.root, "outside")
        os.mkdir(outside)
        os.symlink(outside, os.path.join(self.base, "link"))
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link/file.txt")


if __name__ == "__main__":
    unittest.main()
