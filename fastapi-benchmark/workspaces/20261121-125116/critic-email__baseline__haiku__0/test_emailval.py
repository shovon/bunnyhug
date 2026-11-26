import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        valid = [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'brien@example.io",
            "a_b-c@my-domain.net",
            "user123@123domain.com",
            "x@ex.io",
        ]
        for addr in valid:
            with self.subTest(addr=addr):
                self.assertTrue(is_valid_email(addr))

    def test_rejects_missing_or_extra_at(self):
        invalid = ["", "user", "@example.com", "user@", "a@b@example.com"]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_bad_local_part(self):
        invalid = [
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "us er@example.com",
            "us\"er@example.com",
            "user(comment)@example.com",
            "x" * 65 + "@example.com",
        ]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_bad_domain(self):
        invalid = [
            "user@localhost",
            "user@example",
            "user@-example.com",
            "user@example-.com",
            "user@exa_mple.com",
            "user@example..com",
            "user@.example.com",
            "user@example.c",
            "user@example.123",
            "user@example.com.",
            "user@" + "a" * 64 + ".com",
        ]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_whitespace_and_non_ascii(self):
        invalid = [
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "usér@example.com",
            "user@exämple.com",
        ]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_overlong_address(self):
        addr = "a" * 64 + "@" + ("b" * 60 + ".") * 4 + "com"
        self.assertGreater(len(addr), 254)
        self.assertFalse(is_valid_email(addr))

    def test_rejects_non_strings(self):
        for value in [None, 42, b"user@example.com", ["user@example.com"]]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
