import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        valid = [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'neil@example.com",
            "a_b-c@my-domain.io",
            "x@ab.cd",
            "!#$%&'*+/=?^_`{|}~-@example.com",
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
            "user@@example.com",
            "user@example",            # no dot in domain
            "user@example.c",          # TLD too short
            "user@example.c0m",        # TLD must be alphabetic
            "user@-example.com",       # label starts with hyphen
            "user@example-.com",       # label ends with hyphen
            "user@exa_mple.com",       # underscore not allowed in host
            "user@example..com",       # empty label
            "user@.example.com",       # leading dot in domain
            "user@example.com.",       # trailing dot
            ".user@example.com",       # leading dot in local part
            "user.@example.com",       # trailing dot in local part
            "us..er@example.com",      # consecutive dots
            "us er@example.com",       # space
            "user@exam ple.com",
            "user name@example.com",
            '"quoted"@example.com',    # quoted local parts not supported
            "user@[127.0.0.1]",        # IP literals not supported
            "user@exämple.com",        # non-ASCII not supported
            "a" * 65 + "@example.com", # local part too long
            "user@" + "a" * 64 + ".com",  # label too long
            "a" * 64 + "@" + ".".join(["a" * 63] * 4) + ".com",  # total too long
        ]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_surrounding_whitespace_and_newlines(self):
        for addr in [" user@example.com", "user@example.com ",
                     "user@example.com\n", "user@example.com\r\n",
                     "\tuser@example.com"]:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_non_string_input(self):
        for value in [None, 42, b"user@example.com", ["user@example.com"], {}]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
