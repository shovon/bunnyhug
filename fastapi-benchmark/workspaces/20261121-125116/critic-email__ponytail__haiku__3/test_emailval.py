import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_valid_addresses(self):
        for s in [
            "user@example.com",
            "first.last@sub.example.co.uk",
            "user+tag@example.org",
            "o'neil@example.io",
            "a@b.co",
        ]:
            with self.subTest(s=s):
                self.assertTrue(is_valid_email(s))

    def test_invalid_addresses(self):
        for s in [
            "",
            "plainaddress",
            "@example.com",
            "user@",
            "user@example",
            "user@@example.com",
            "user@exa mple.com",
            " user@example.com",
            "user@example.com\n",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "user@-example.com",
            "user@example-.com",
            "user@example.c",
            "user@example.com.",
            "user@1.2.3.4",
            "a" * 65 + "@example.com",
            "a" * 250 + "@x.com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_non_string_input(self):
        for v in [None, 123, b"user@example.com", ["user@example.com"]]:
            with self.subTest(v=v):
                self.assertFalse(is_valid_email(v))


if __name__ == "__main__":
    unittest.main()
