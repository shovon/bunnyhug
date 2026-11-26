import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPath(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = os.path.realpath(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_ok(self):
        self.assertEqual(safe_upload_path(self.base, "a.txt"),
                         os.path.join(self.base, "a.txt"))
        self.assertEqual(safe_upload_path(self.base, "sub/a.txt"),
                         os.path.join(self.base, "sub", "a.txt"))
        self.assertEqual(safe_upload_path(self.base, "sub/../a.txt"),
                         os.path.join(self.base, "a.txt"))

    def test_rejects(self):
        for bad in ["../x", "a/../../x", "/etc/passwd", "", ".", "..",
                    "a\0b", "sub/.."]:
            with self.assertRaises(ValueError, msg=repr(bad)):
                safe_upload_path(self.base, bad)

    def test_sibling_prefix(self):
        # base "/tmp/x" must not admit "/tmp/x-evil/f"
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "../" + os.path.basename(self.base) + "-evil/f")

    def test_symlink_escape(self):
        with tempfile.TemporaryDirectory() as outside:
            os.symlink(outside, os.path.join(self.base, "link"))
            with self.assertRaises(ValueError):
                safe_upload_path(self.base, "link/f")


if __name__ == "__main__":
    unittest.main()
