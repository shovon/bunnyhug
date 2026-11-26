import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        for addr in [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'brien@example.com",
            "a_b-c@my-domain.io",
            "123@numbers.net",
        ]:
            with self.subTest(addr=addr):
                self.assertTrue(is_valid_email(addr))

    def test_rejects_malformed_addresses(self):
        for addr in [
            "",
            "plainaddress",
            "@example.com",
            "user@",
            "user@example",
            "user@@example.com",
            "user@exa mple.com",
            " user@example.com",
            "user@example.com ",
            "user.@example.com",
            ".user@example.com",
            "us..er@example.com",
            "user@.example.com",
            "user@example..com",
            "user@-example.com",
            "user@example-.com",
            "user@example.c",
            "user@example.c0m",
            "user@192.168.1.1",
            '"quoted"@example.com',
            "user@exam_ple.com",
            "us er@example.com",
        ]:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_enforces_length_limits(self):
        long_local = "a" * 65 + "@example.com"
        self.assertFalse(is_valid_email(long_local))
        self.assertTrue(is_valid_email("a" * 64 + "@example.com"))

        long_label = "user@" + "a" * 64 + ".com"
        self.assertFalse(is_valid_email(long_label))

        too_long = "a" * 64 + "@" + ".".join(["a" * 60] * 4) + ".com"
        self.assertGreater(len(too_long), 254)
        self.assertFalse(is_valid_email(too_long))

    def test_non_string_input_returns_false(self):
        for value in [None, 42, b"user@example.com", ["user@example.com"]]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
