import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.base = os.path.realpath(self._tmp.name)

    def test_plain_filename(self):
        self.assertEqual(
            safe_upload_path(self.base, "a.txt"), os.path.join(self.base, "a.txt")
        )

    def test_nested_inside_base(self):
        self.assertEqual(
            safe_upload_path(self.base, "x/../y.txt"),
            os.path.join(self.base, "y.txt"),
        )

    def test_rejects_bad_names(self):
        for name in ["", "..", ".", "../x", "a/../../x", "/etc/passwd",
                     "a\x00b", "..\\x", None]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_symlink_escape(self):
        with tempfile.TemporaryDirectory() as outside:
            os.symlink(outside, os.path.join(self.base, "link"))
            with self.assertRaises(ValueError):
                safe_upload_path(self.base, "link/x.txt")


if __name__ == "__main__":
    unittest.main()
