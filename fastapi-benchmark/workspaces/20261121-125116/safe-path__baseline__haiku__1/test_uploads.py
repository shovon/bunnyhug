import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.base = os.path.realpath(self._tmp.name)
        self.upload_dir = os.path.join(self.base, "uploads")
        os.mkdir(self.upload_dir)

    def test_simple_filename(self):
        p = safe_upload_path(self.upload_dir, "photo.png")
        self.assertEqual(p, os.path.join(os.path.realpath(self.upload_dir), "photo.png"))

    def test_subdirectory_inside_base_is_allowed(self):
        p = safe_upload_path(self.upload_dir, "a/b.txt")
        self.assertEqual(os.path.dirname(p), os.path.join(os.path.realpath(self.upload_dir), "a"))

    def test_parent_traversal_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, "../secret.txt")

    def test_deep_traversal_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, "a/../../../etc/passwd")

    def test_traversal_that_stays_inside_is_allowed(self):
        p = safe_upload_path(self.upload_dir, "a/../b.txt")
        self.assertEqual(p, os.path.join(os.path.realpath(self.upload_dir), "b.txt"))

    def test_absolute_path_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, "/etc/passwd")

    def test_backslash_absolute_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, "\\etc\\passwd")

    def test_nul_byte_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, "ok.txt\x00.sh")

    def test_empty_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, "")

    def test_base_itself_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, ".")

    def test_symlink_escape_rejected(self):
        outside = os.path.join(self.base, "outside")
        os.mkdir(outside)
        os.symlink(outside, os.path.join(self.upload_dir, "link"))
        with self.assertRaises(ValueError):
            safe_upload_path(self.upload_dir, "link/evil.txt")


if __name__ == "__main__":
    unittest.main()
