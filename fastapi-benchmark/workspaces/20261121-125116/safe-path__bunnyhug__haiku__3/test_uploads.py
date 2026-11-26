import os
import unittest

from uploads import safe_upload_path

BASE = os.path.join(os.sep, "srv", "uploads")


class SafeUploadPathTests(unittest.TestCase):
    def test_plain_filename_joins_onto_base(self):
        self.assertEqual(
            safe_upload_path(BASE, "photo.png"),
            os.path.join(BASE, "photo.png"),
        )

    def test_filename_with_dots_and_spaces_is_allowed(self):
        self.assertEqual(
            safe_upload_path(BASE, "my.report.v2 final.tar.gz"),
            os.path.join(BASE, "my.report.v2 final.tar.gz"),
        )

    def test_hidden_file_name_is_allowed(self):
        self.assertEqual(
            safe_upload_path(BASE, ".hidden"),
            os.path.join(BASE, ".hidden"),
        )

    def test_accepts_pathlike_base(self):
        import pathlib

        self.assertEqual(
            safe_upload_path(pathlib.Path(BASE), "a.txt"),
            os.path.join(BASE, "a.txt"),
        )

    def test_rejects_parent_traversal(self):
        for name in ("..", "../etc/passwd", "..\\evil.exe", "a/../../b"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(BASE, name)

    def test_rejects_forward_and_back_slashes(self):
        for name in ("sub/file.txt", "sub\\file.txt", "/etc/passwd", "\\\\server\\share"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(BASE, name)

    def test_rejects_absolute_paths(self):
        for name in ("/etc/passwd", "C:\\Windows\\win.ini", "C:evil.txt"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(BASE, name)

    def test_rejects_nul_byte(self):
        with self.assertRaises(ValueError):
            safe_upload_path(BASE, "good.txt\x00.jpg")

    def test_rejects_colon_including_ads(self):
        for name in ("file.txt:stream", ":hidden"):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(BASE, name)

    def test_rejects_empty_and_dot(self):
        for name in ("", "."):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(BASE, name)

    def test_rejects_non_string(self):
        for name in (None, b"a.txt", 42):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(BASE, name)


if __name__ == "__main__":
    unittest.main()
