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

    def test_plain_and_nested(self):
        self.assertEqual(safe_upload_path(self.base, "a.txt"), os.path.join(self.base, "a.txt"))
        self.assertEqual(safe_upload_path(self.base, "d/a.txt"), os.path.join(self.base, "d", "a.txt"))
        self.assertEqual(safe_upload_path(self.base, "./a.txt"), os.path.join(self.base, "a.txt"))

    def test_rejects_unsafe(self):
        for bad in ["", None, "..", "../x", "a/../../x", "a/..\\..\\x", "/etc/passwd",
                    "\\windows\\x", "C:\\x", "a\x00.txt", ".", "./", "a/.."]:
            with self.assertRaises(ValueError, msg=repr(bad)):
                safe_upload_path(self.base, bad)

    def test_symlink_escape(self):
        with tempfile.TemporaryDirectory() as outside:
            os.symlink(outside, os.path.join(self.base, "link"))
            with self.assertRaises(ValueError):
                safe_upload_path(self.base, "link/x")


if __name__ == "__main__":
    unittest.main()
