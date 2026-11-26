import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.base = os.path.join(self._tmp.name, "uploads")
        os.mkdir(self.base)

    def test_plain_filename_is_joined_onto_base(self):
        path = safe_upload_path(self.base, "photo.png")
        self.assertEqual(path, os.path.join(self.base, "photo.png"))

    def test_dotfile_and_dots_inside_name_are_allowed(self):
        self.assertEqual(
            safe_upload_path(self.base, ".hidden"),
            os.path.join(self.base, ".hidden"),
        )
        self.assertEqual(
            safe_upload_path(self.base, "archive.tar.gz"),
            os.path.join(self.base, "archive.tar.gz"),
        )
        self.assertEqual(
            safe_upload_path(self.base, "..."),
            os.path.join(self.base, "..."),
        )

    def test_parent_traversal_is_rejected(self):
        for name in ["..", "../secret", "../../etc/passwd"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_absolute_paths_are_rejected(self):
        for name in ["/etc/passwd", "/tmp/x"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_backslash_separators_are_rejected(self):
        for name in ["..\\secret", "sub\\file.txt", "C:\\Windows\\x"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_subdirectory_paths_are_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "sub/file.txt")

    def test_dot_names_are_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, ".")

    def test_empty_and_nul_names_are_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "")
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "a\x00b")

    def test_non_string_is_rejected(self):
        with self.assertRaises(TypeError):
            safe_upload_path(self.base, None)
        with self.assertRaises(TypeError):
            safe_upload_path(self.base, b"file.txt")

    def test_symlink_pointing_outside_base_is_rejected(self):
        outside = os.path.join(self._tmp.name, "outside")
        os.mkdir(outside)
        link = os.path.join(self.base, "link")
        os.symlink(outside, link)
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link")

    def test_symlink_to_base_itself_is_rejected(self):
        link = os.path.join(self.base, "self")
        os.symlink(self.base, link)
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "self")

    def test_symlink_inside_base_is_allowed(self):
        inside = os.path.join(self.base, "real")
        os.mkdir(inside)
        os.symlink(inside, os.path.join(self.base, "alias"))
        self.assertEqual(
            safe_upload_path(self.base, "alias"),
            os.path.join(self.base, "alias"),
        )


if __name__ == "__main__":
    unittest.main()
