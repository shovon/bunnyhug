import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = os.path.join(self._tmp.name, "uploads")
        os.mkdir(self.base)

    def tearDown(self):
        self._tmp.cleanup()

    def test_plain_filename_is_joined(self):
        self.assertEqual(
            safe_upload_path(self.base, "photo.png"),
            os.path.join(self.base, "photo.png"),
        )

    def test_dotfile_and_triple_dot_are_allowed(self):
        self.assertEqual(
            safe_upload_path(self.base, ".hidden"),
            os.path.join(self.base, ".hidden"),
        )
        self.assertEqual(
            safe_upload_path(self.base, "..."),
            os.path.join(self.base, "..."),
        )

    def test_rejects_parent_traversal(self):
        for name in ["..", "../secret", "../../etc/passwd", "a/../../b"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_absolute_paths(self):
        for name in ["/etc/passwd", "/tmp/x"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_backslash_separators(self):
        for name in ["..\\secret", "sub\\file", "C:\\Windows\\x"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_subdirectories(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "sub/file.txt")

    def test_rejects_empty_dot_and_nul(self):
        for name in ["", ".", "bad\x00name"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_rejects_non_string(self):
        with self.assertRaises(TypeError):
            safe_upload_path(self.base, None)
        with self.assertRaises(TypeError):
            safe_upload_path(self.base, b"file.txt")

    def test_rejects_symlink_escaping_base(self):
        outside = os.path.join(self._tmp.name, "outside.txt")
        with open(outside, "w") as f:
            f.write("x")
        link = os.path.join(self.base, "link.txt")
        os.symlink(outside, link)
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link.txt")

    def test_allows_symlink_staying_inside_base(self):
        inside = os.path.join(self.base, "real.txt")
        with open(inside, "w") as f:
            f.write("x")
        os.symlink(inside, os.path.join(self.base, "alias.txt"))
        self.assertEqual(
            safe_upload_path(self.base, "alias.txt"),
            os.path.join(self.base, "alias.txt"),
        )

    def test_nonexistent_base_dir_is_handled_lexically(self):
        missing = os.path.join(self._tmp.name, "missing")
        self.assertEqual(
            safe_upload_path(missing, "a.txt"),
            os.path.join(missing, "a.txt"),
        )


if __name__ == "__main__":
    unittest.main()
