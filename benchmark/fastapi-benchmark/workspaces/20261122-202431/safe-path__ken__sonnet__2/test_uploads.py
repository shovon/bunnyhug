import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = os.path.realpath(self.tmp.name)
        self.addCleanup(self.tmp.cleanup)

    def test_plain(self):
        self.assertEqual(safe_upload_path(self.base, "a.txt"),
                         os.path.join(self.base, "a.txt"))

    def test_subdir_and_inner_dotdot(self):
        self.assertEqual(safe_upload_path(self.base, "x/../a.txt"),
                         os.path.join(self.base, "a.txt"))

    def test_rejects(self):
        for bad in ["", "..", "../a", "a/../../b", "/etc/passwd", ".",
                    "a\0b", "..\\a", "x/.."]:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, bad)

    def test_symlink_escape(self):
        with tempfile.TemporaryDirectory() as outside:
            os.symlink(outside, os.path.join(self.base, "link"))
            with self.assertRaises(ValueError):
                safe_upload_path(self.base, "link/a.txt")

    def test_sibling_prefix(self):
        # base "/t/up" must not admit "/t/up-evil/x"
        sib = self.base + "-evil"
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "../" + os.path.basename(sib) + "/x")


if __name__ == "__main__":
    unittest.main()
