import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = os.path.realpath(self._tmp.name)
        self.outside = tempfile.TemporaryDirectory()

    def tearDown(self):
        self._tmp.cleanup()
        self.outside.cleanup()

    def test_plain_name_is_joined_under_base(self):
        self.assertEqual(
            safe_upload_path(self.base, "photo.png"),
            os.path.join(self.base, "photo.png"),
        )

    def test_rejects_traversal_and_absolute_names(self):
        for bad in ("..", ".", "", "../x", "a/b", "a\\b", "/etc/passwd", "x\x00y"):
            with self.subTest(name=bad):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, bad)

    def test_rejects_symlink_escaping_base(self):
        target = os.path.join(self.outside.name, "secret")
        with open(target, "w") as f:
            f.write("x")
        link = os.path.join(self.base, "link")
        os.symlink(target, link)
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link")

    def test_rejects_non_str(self):
        with self.assertRaises(TypeError):
            safe_upload_path(self.base, b"photo.png")


if __name__ == "__main__":
    unittest.main()
