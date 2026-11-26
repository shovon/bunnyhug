import os
import unittest

from uploads import safe_upload_path


BASE = os.path.join(os.sep, "srv", "uploads")


class SafeUploadPathAcceptsTest(unittest.TestCase):
    def test_plain_filename_is_joined(self):
        self.assertEqual(
            safe_upload_path(BASE, "photo.png"),
            os.path.join(BASE, "photo.png"),
        )

    def test_filename_with_inner_dots_is_allowed(self):
        self.assertEqual(
            safe_upload_path(BASE, "archive..tar.gz"),
            os.path.join(BASE, "archive..tar.gz"),
        )

    def test_hidden_filename_is_allowed(self):
        self.assertEqual(
            safe_upload_path(BASE, ".hidden"),
            os.path.join(BASE, ".hidden"),
        )

    def test_result_is_direct_child_of_base(self):
        result = safe_upload_path(BASE, "a.txt")
        self.assertEqual(os.path.dirname(result), BASE)


class SafeUploadPathRejectsTest(unittest.TestCase):
    def assertRejected(self, filename):
        with self.assertRaises(ValueError):
            safe_upload_path(BASE, filename)

    def test_parent_traversal(self):
        self.assertRejected("..")
        self.assertRejected("../etc/passwd")
        self.assertRejected("../../secret")

    def test_current_dir(self):
        self.assertRejected(".")

    def test_empty(self):
        self.assertRejected("")

    def test_forward_slash_subpath(self):
        self.assertRejected("sub/file.txt")
        self.assertRejected("a/../../b")

    def test_backslash_separators(self):
        self.assertRejected("..\\..\\secret")
        self.assertRejected("sub\\file.txt")

    def test_absolute_posix_path(self):
        self.assertRejected("/etc/passwd")

    def test_absolute_windows_style_paths(self):
        self.assertRejected("C:\\Windows\\win.ini")
        self.assertRejected("C:evil.txt")
        self.assertRejected("\\\\server\\share\\x")

    def test_nul_byte(self):
        self.assertRejected("safe.txt\x00../../etc/passwd")

    def test_non_string(self):
        with self.assertRaises(ValueError):
            safe_upload_path(BASE, None)
        with self.assertRaises(ValueError):
            safe_upload_path(BASE, b"file.txt")


if __name__ == "__main__":
    unittest.main()
