import os
import tempfile
import unittest

from uploads import safe_upload_path


class SafeUploadPathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.base = os.path.realpath(self._tmp.name)
        self.outside = tempfile.mkdtemp()
        self.addCleanup(lambda: os.rmdir(self.outside))

    def test_simple_filename_is_joined_onto_base(self):
        path = safe_upload_path(self.base, "photo.png")
        self.assertEqual(path, os.path.join(self.base, "photo.png"))

    def test_nested_filename_inside_base_is_allowed(self):
        path = safe_upload_path(self.base, "2026/report.pdf")
        self.assertEqual(path, os.path.join(self.base, "2026", "report.pdf"))

    def test_parent_traversal_is_rejected(self):
        for name in ["../secret.txt", "a/../../secret.txt", "..", "../"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_absolute_posix_path_is_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, os.path.join(self.outside, "x.txt"))
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "/etc/passwd")

    def test_windows_absolute_and_drive_paths_are_rejected(self):
        for name in ["C:\\Windows\\win.ini", "C:evil.txt", "\\\\server\\share\\x"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_empty_and_base_equivalent_names_are_rejected(self):
        for name in ["", ".", "sub/.."]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    safe_upload_path(self.base, name)

    def test_nul_byte_is_rejected(self):
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "ok.txt\x00../../etc")

    def test_symlink_inside_base_pointing_outside_is_rejected(self):
        link = os.path.join(self.base, "link")
        os.symlink(self.outside, link)
        with self.assertRaises(ValueError):
            safe_upload_path(self.base, "link/x.txt")

    def test_base_dir_given_as_symlink_still_works(self):
        link_dir = self.base + "_link"
        os.symlink(self.base, link_dir)
        self.addCleanup(os.remove, link_dir)
        path = safe_upload_path(link_dir, "file.txt")
        self.assertEqual(path, os.path.join(self.base, "file.txt"))


if __name__ == "__main__":
    unittest.main()
