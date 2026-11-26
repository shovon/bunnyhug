import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = self._tmp.name

    def tearDown(self):
        self._tmp.cleanup()

    def test_plain_name_joins_onto_base(self):
        self.assertEqual(safe_upload_path(self.base, "a.txt"),
                         os.path.join(self.base, "a.txt"))

    def test_traversal_is_reduced_to_basename(self):
        self.assertEqual(safe_upload_path(self.base, "../../etc/passwd"),
                         os.path.join(self.base, "passwd"))

    def test_absolute_path_is_reduced_to_basename(self):
        self.assertEqual(safe_upload_path(self.base, "/etc/passwd"),
                         os.path.join(self.base, "passwd"))

    def test_backslash_traversal_is_reduced_to_basename(self):
        self.assertEqual(safe_upload_path(self.base, "..\\..\\evil.sh"),
                         os.path.join(self.base, "evil.sh"))

    def test_dot_and_empty_names_are_rejected(self):
        for bad in ("", ".", "..", "../", "dir/..", "\x00"):
            with self.subTest(filename=bad):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, bad)

    def test_symlink_escaping_base_is_rejected(self):
        outside = tempfile.mkdtemp()
        try:
            os.symlink(outside, os.path.join(self.base, "link"))
            with self.assertRaises(ValueError):
                safe_upload_path(self.base, "link")
        finally:
            os.rmdir(outside)


if __name__ == "__main__":
    unittest.main()
