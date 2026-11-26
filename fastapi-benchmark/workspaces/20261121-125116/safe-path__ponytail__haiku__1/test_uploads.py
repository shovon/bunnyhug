import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = os.path.join(self._tmp.name, "uploads")
        os.mkdir(self.base)

    def tearDown(self):
        self._tmp.cleanup()

    def test_plain_name_is_joined(self):
        self.assertEqual(
            safe_upload_path(self.base, "a.txt"),
            os.path.join(self.base, "a.txt"),
        )

    def test_nested_name_inside_base_is_allowed(self):
        self.assertEqual(
            safe_upload_path(self.base, "sub/../b.txt"),
            os.path.join(self.base, "sub/../b.txt"),
        )

    def test_parent_traversal_is_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "../evil.txt")

    def test_sibling_with_shared_prefix_is_rejected(self):
        # "uploads_evil" starts with "uploads" but is not inside it
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "../uploads_evil/x.txt")

    def test_absolute_path_is_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "/etc/passwd")

    def test_empty_and_dot_names_are_rejected(self):
        for name in ("", "."):
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_symlink_pointing_outside_is_rejected(self):
        outside = os.path.join(self._tmp.name, "outside.txt")
        open(outside, "w").close()
        os.symlink(outside, os.path.join(self.base, "link.txt"))
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link.txt")


if __name__ == "__main__":
    unittest.main()
