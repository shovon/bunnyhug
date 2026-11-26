import os
import unittest

from uploads import safe_upload_path


class SafeUploadPathTest(unittest.TestCase):
    def test_plain_name_joins_onto_base(self):
        self.assertEqual(
            safe_upload_path("/srv/uploads", "photo.png"),
            os.path.join("/srv/uploads", "photo.png"),
        )

    def test_rejects_traversal_and_separators(self):
        bad = [
            "../etc/passwd",
            "..",
            ".",
            "a/b.txt",
            "/etc/passwd",
            "..\\evil.exe",
            "C:\\Windows\\x",
            "name\x00.txt",
            "",
        ]
        for name in bad:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path("/srv/uploads", name)

    def test_dotfile_and_dots_in_name_are_fine(self):
        self.assertEqual(
            safe_upload_path("/srv/uploads", "..hidden.tar.gz"),
            os.path.join("/srv/uploads", "..hidden.tar.gz"),
        )


if __name__ == "__main__":
    unittest.main()
