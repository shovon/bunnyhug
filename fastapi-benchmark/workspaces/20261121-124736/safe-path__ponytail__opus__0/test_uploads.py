import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = os.path.realpath(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_plain_and_nested_names_allowed(self):
        self.assertEqual(safe_upload_path(self.base, "a.txt"), os.path.join(self.base, "a.txt"))
        self.assertEqual(safe_upload_path(self.base, "sub/a.txt"), os.path.join(self.base, "sub", "a.txt"))

    def test_rejects_escapes(self):
        sibling = self.base + "-evil"  # prefix trick: commonpath, not startswith
        for bad in ["../x", "a/../../x", "/etc/passwd", "", ".", "a\0b",
                    os.path.join("..", os.path.basename(sibling), "x")]:
            with self.assertRaises(ValueError, msg=bad):
                safe_upload_path(self.base, bad)

    def test_rejects_symlink_out(self):
        os.symlink("/", os.path.join(self.base, "link"))
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link/etc/passwd")


if __name__ == "__main__":
    unittest.main()
