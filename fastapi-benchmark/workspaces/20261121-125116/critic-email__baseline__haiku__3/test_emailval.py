import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        valid = [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'brien@example.com",
            "a_b-c@my-domain.io",
            "123@numbers.net",
            "x@ab.cd",
            "u!#$%&'*+/=?^_`{|}~-@example.com",
            "a" * 64 + "@example.com",
        ]
        for addr in valid:
            with self.subTest(addr=addr):
                self.assertTrue(is_valid_email(addr))

    def test_rejects_malformed_addresses(self):
        invalid = [
            "",
            "plainaddress",
            "@example.com",
            "user@",
            "user@example",          # no dot in domain
            "user@.example.com",
            "user@example..com",
            "user@-example.com",
            "user@example-.com",
            "user@exa mple.com",
            "user@example.c",        # TLD too short
            "user@example.c0m",      # TLD must be alphabetic
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "us er@example.com",
            "user@@example.com",
            "user@exa@mple.com",
            "user@example.com\n",
            " user@example.com",
            "user@example.com ",
            "user(comment)@example.com",
            "\"quoted\"@example.com",
            "user@[127.0.0.1]",
            "üser@example.com",      # non-ASCII
            "user@exämple.com",
        ]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_length_violations(self):
        too_long_local = "a" * 65 + "@example.com"
        too_long_label = "a" * 64 + ".com"
        label_ok = "a" * 63
        too_long_total = (
            "a" * 64 + "@" + ".".join([label_ok] * 3) + "." + "b" * 40
        )
        self.assertFalse(is_valid_email(too_long_local))
        self.assertFalse(is_valid_email("user@" + too_long_label))
        self.assertFalse(is_valid_email(too_long_total))
        self.assertTrue(is_valid_email("user@" + label_ok + ".com"))

    def test_rejects_non_string_input(self):
        for value in [None, 123, b"user@example.com", ["user@example.com"]]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
