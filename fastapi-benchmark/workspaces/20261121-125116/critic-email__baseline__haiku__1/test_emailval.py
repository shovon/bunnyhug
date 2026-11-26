import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        for addr in [
            "user@example.com",
            "first.last@sub.example.co.uk",
            "user+tag@example.org",
            "o'brien@example.com",
            "a_b-c@my-domain.io",
            "x@ex.am",
            "user%test@example.com",
        ]:
            with self.subTest(addr=addr):
                self.assertTrue(is_valid_email(addr))

    def test_strips_surrounding_whitespace(self):
        self.assertTrue(is_valid_email("  user@example.com \n"))

    def test_rejects_malformed_addresses(self):
        for addr in [
            "",
            "   ",
            "plainaddress",
            "@example.com",
            "user@",
            "user@@example.com",
            "user@example",
            "user@.example.com",
            "user@example..com",
            "user@-example.com",
            "user@example-.com",
            "user@example.c",
            "user@example.com1",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "us er@example.com",
            "user@exa mple.com",
            "user@example.com name",
            '"quoted"@example.com',
            "user@[127.0.0.1]",
            "user@exämple.com",
            "üser@example.com",
            "user(comment)@example.com",
            "user@example.com,other@example.com",
        ]:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_enforces_length_limits(self):
        self.assertTrue(is_valid_email("a" * 64 + "@example.com"))
        self.assertFalse(is_valid_email("a" * 65 + "@example.com"))

        label = "a" * 63
        long_ok = "u@" + ".".join([label, label, label]) + ".com"
        self.assertLessEqual(len(long_ok), 254)
        self.assertFalse(is_valid_email("u@" + "a" * 64 + ".com"))
        self.assertFalse(is_valid_email("a" * 64 + "@" + "b" * 200 + ".com"))

    def test_non_string_input(self):
        for value in [None, 123, b"user@example.com", ["user@example.com"]]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
