import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        valid = [
            "user@example.com",
            "first.last@example.com",
            "first.last+tag@sub.example.co.uk",
            "o'neil@example.org",
            "a@b.co",
            "user_name-1@my-domain.io",
            "x@xn--p1ai",
            "a" * 64 + "@example.com",
        ]
        for addr in valid:
            with self.subTest(addr=addr):
                self.assertTrue(is_valid_email(addr))

    def test_rejects_malformed_addresses(self):
        invalid = [
            "",
            "plain",
            "@example.com",
            "user@",
            "user",
            "user@@example.com",
            "a@b@example.com",
            "user@localhost",
            "user@example",
            "user@example.c",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "user@-example.com",
            "user@example-.com",
            "user@exam_ple.com",
            "user@example..com",
            "user@[127.0.0.1]",
            '"quoted"@example.com',
            "user name@example.com",
            "user@exa mple.com",
            "user@example.123",
            "user@example.com.",
        ]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_whitespace_and_control_characters(self):
        for addr in [" user@example.com", "user@example.com ", "user@example.com\n",
                     "user@example.com\x00", "\tuser@example.com"]:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_non_ascii(self):
        self.assertFalse(is_valid_email("üser@example.com"))
        self.assertFalse(is_valid_email("user@exämple.com"))

    def test_enforces_length_limits(self):
        too_long_local = "a" * 65 + "@example.com"
        self.assertFalse(is_valid_email(too_long_local))

        label = "a" * 63
        too_long_total = "a" * 64 + "@" + ".".join([label, label, label, "com"])
        self.assertGreater(len(too_long_total), 254)
        self.assertFalse(is_valid_email(too_long_total))

        long_label = "a" * 64 + ".com"
        self.assertFalse(is_valid_email("user@" + long_label))

    def test_rejects_non_strings(self):
        for value in [None, 123, b"user@example.com", ["user@example.com"]]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
