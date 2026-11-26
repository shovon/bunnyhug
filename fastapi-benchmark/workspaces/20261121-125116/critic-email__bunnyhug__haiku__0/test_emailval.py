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
            "x@xn--p1ai.xn--p1ai",
            "1234567890@example.com",
            "user%percent@example.com",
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
            "user@example",
            "user@@example.com",
            "user@exa mple.com",
            "us er@example.com",
            "user@example..com",
            "user@.example.com",
            "user@example.com.",
            "user@-example.com",
            "user@example-.com",
            "user@example.c",
            "user@example.123",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            '"quoted"@example.com',
            "user@[127.0.0.1]",
            "user@exam_ple.com",
        ]
        for addr in invalid:
            with self.subTest(addr=addr):
                self.assertFalse(is_valid_email(addr))

    def test_rejects_surrounding_whitespace(self):
        self.assertFalse(is_valid_email(" user@example.com"))
        self.assertFalse(is_valid_email("user@example.com "))
        self.assertFalse(is_valid_email("user@example.com\n"))

    def test_rejects_non_ascii(self):
        self.assertFalse(is_valid_email("josé@example.com"))
        self.assertFalse(is_valid_email("user@exämple.com"))

    def test_length_limits(self):
        local_64 = "a" * 64
        self.assertTrue(is_valid_email(local_64 + "@example.com"))
        self.assertFalse(is_valid_email("a" * 65 + "@example.com"))

        label_63 = "a" * 63
        self.assertTrue(is_valid_email(f"user@{label_63}.com"))
        self.assertFalse(is_valid_email(f"user@{'a' * 64}.com"))

        # 254 total: 64 + 1 + 189 chars in the domain.
        domain = ".".join(["a" * 63, "a" * 63, "a" * 61])  # 189 chars
        addr_254 = local_64 + "@" + domain
        self.assertEqual(len(addr_254), 254)
        self.assertTrue(is_valid_email(addr_254))
        self.assertFalse(is_valid_email(addr_254 + "x"))

    def test_non_string_input(self):
        for value in [None, 42, b"user@example.com", ["user@example.com"]]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
