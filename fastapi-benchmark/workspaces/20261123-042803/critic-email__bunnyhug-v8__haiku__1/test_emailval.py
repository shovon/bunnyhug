import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        for s in [
            "user@example.com",
            "first.last+tag@sub.example.co.uk",
            "o'neil@x-y.org",
            "a" * 64 + "@example.com",
        ]:
            with self.subTest(s=s):
                self.assertTrue(is_valid_email(s))

    def test_rejects_malformed_addresses(self):
        for s in [
            "",
            "plain",
            "a@b",
            "a@b@example.com",
            "@example.com",
            "user@",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "us er@example.com",
            "user@-example.com",
            "user@example-.com",
            "user@example..com",
            "user@example.c",
            "user@example.c0m",
            "user@example.com\n",
            " user@example.com",
            "a" * 65 + "@example.com",
            "user@" + "a" * 250 + ".com",
            "üser@example.com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_rejects_non_strings(self):
        for v in [None, 123, b"user@example.com", ["user@example.com"]]:
            with self.subTest(v=v):
                self.assertFalse(is_valid_email(v))


if __name__ == "__main__":
    unittest.main()
