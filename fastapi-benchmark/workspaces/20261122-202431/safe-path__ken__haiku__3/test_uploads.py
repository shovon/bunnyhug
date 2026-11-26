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

    def test_plain_name(self):
        self.assertEqual(
            safe_upload_path(self.base, "a.txt"),
            os.path.join(self.base, "a.txt"),
        )

    def test_rejects_traversal_and_separators(self):
        for bad in ["../x", "..", ".", "", "a/b", "/etc/passwd",
                    "..\\x", "a\\b", "x\x00y", "C:evil"]:
            with self.subTest(name=bad):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, bad)

    def test_rejects_non_string(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, None)

    def test_rejects_symlink_escape(self):
        outside = tempfile.mkdtemp()
        try:
            link = os.path.join(self.base, "link")
            os.symlink(outside, link)
            with self.assertRaises(ValueError):
                safe_upload_path(self.base, "link")
        finally:
            os.rmdir(outside)

    def test_base_dir_may_be_symlink(self):
        real = tempfile.mkdtemp()
        try:
            link = os.path.join(tempfile.mkdtemp(), "base")
            os.symlink(real, link)
            self.assertEqual(
                safe_upload_path(link, "ok.bin"),
                os.path.join(link, "ok.bin"),
            )
        finally:
            os.rmdir(real)


if __name__ == "__main__":
    unittest.main()
