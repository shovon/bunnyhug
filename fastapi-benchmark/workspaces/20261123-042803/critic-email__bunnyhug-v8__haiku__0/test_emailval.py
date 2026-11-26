import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        for s in [
            "user@example.com",
            "first.last+tag@sub.example.co.uk",
            "o'brien_1@my-domain.io",
        ]:
            with self.subTest(s=s):
                self.assertTrue(is_valid_email(s))

    def test_rejects_malformed_addresses(self):
        for s in [
            "",
            "plainaddress",
            "@example.com",
            "user@",
            "user@localhost",
            "user@@example.com",
            "user@exa mple.com",
            " user@example.com",
            "user@example.com ",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "user@-example.com",
            "user@example-.com",
            "user@example.c",
            "user@example.com\n",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_rejects_non_strings(self):
        self.assertFalse(is_valid_email(None))
        self.assertFalse(is_valid_email(b"user@example.com"))

    def test_length_limits(self):
        self.assertTrue(is_valid_email("a" * 64 + "@example.com"))
        self.assertFalse(is_valid_email("a" * 65 + "@example.com"))
        long_domain = ".".join(["a" * 63] * 4) + ".com"  # > 254 chars total
        self.assertFalse(is_valid_email("u@" + long_domain))


if __name__ == "__main__":
    unittest.main()
