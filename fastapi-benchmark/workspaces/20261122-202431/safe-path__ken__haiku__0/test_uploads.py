import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = self._tmp.name
        self.outside = tempfile.mkdtemp()

    def tearDown(self):
        self._tmp.cleanup()

    def test_plain_name(self):
        self.assertEqual(
            safe_upload_path(self.base, "a.txt"),
            os.path.join(self.base, "a.txt"),
        )

    def test_rejects_traversal(self):
        for name in ["..", "../x", "../../etc/passwd", "a/../../x"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_absolute(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, os.path.join(self.outside, "x"))

    def test_rejects_dot_and_empty(self):
        for name in [".", "", "./"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_symlink_out_of_base(self):
        link = os.path.join(self.base, "link")
        os.symlink(self.outside, link)
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link")

    def test_rejects_non_string(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, None)


if __name__ == "__main__":
    unittest.main()
