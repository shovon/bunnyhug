import os
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self.base = os.path.abspath(os.path.join(os.sep, "srv", "uploads"))

    def test_plain_filename_is_joined(self):
        self.assertEqual(
            safe_upload_path(self.base, "photo.png"),
            os.path.join(self.base, "photo.png"),
        )

    def test_base_dir_trailing_separator_is_normalised(self):
        self.assertEqual(
            safe_upload_path(self.base + os.sep, "a.txt"),
            os.path.join(self.base, "a.txt"),
        )

    def test_dotted_but_plain_names_are_allowed(self):
        self.assertEqual(
            safe_upload_path(self.base, "..hidden"),
            os.path.join(self.base, "..hidden"),
        )
        self.assertEqual(
            safe_upload_path(self.base, "archive.tar.gz"),
            os.path.join(self.base, "archive.tar.gz"),
        )

    def test_traversal_is_rejected(self):
        for bad in ["..", ".", "../etc/passwd", "..\\evil", "a/../../b"]:
            with self.subTest(filename=bad):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, bad)

    def test_separators_are_rejected(self):
        for bad in ["sub/file.txt", "sub\\file.txt", "/etc/passwd", "\\\\server\\share"]:
            with self.subTest(filename=bad):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, bad)

    def test_windows_drive_relative_names_are_rejected(self):
        # "C:evil.txt" is only a drive-relative path on Windows; on POSIX it is
        # an ordinary filename, so only the backslash form is checked portably.
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "C:\\evil.txt")

    def test_nul_byte_is_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "ok.txt\x00.jpg")

    def test_empty_and_non_string_are_rejected(self):
        for bad in ["", None, b"file.txt", 42]:
            with self.subTest(filename=bad):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, bad)


if __name__ == "__main__":
    unittest.main()
