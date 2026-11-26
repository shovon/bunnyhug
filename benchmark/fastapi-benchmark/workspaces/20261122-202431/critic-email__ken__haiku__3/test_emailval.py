import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        for s in [
            "user@example.com",
            "first.last@sub.example.co.uk",
            "user+tag@example.org",
            "o'neil@example.io",
            "a_b-c@my-domain.com",
            "x@xn--80ak6aa92e.com",
            "a" * 64 + "@example.com",
        ]:
            with self.subTest(s=s):
                self.assertTrue(is_valid_email(s))

    def test_rejects_malformed_addresses(self):
        for s in [
            "",
            "plainaddress",
            "@example.com",
            "user@",
            "user@@example.com",
            "user@example",
            "user@example.c",
            "user@.example.com",
            "user@example..com",
            "user@-example.com",
            "user@example-.com",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "user name@example.com",
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "user@exa_mple.com",
            "user@example.123",
            "a" * 65 + "@example.com",
            "user@" + "a" * 64 + ".com" + "." + "b" * 190,
            "a@b@example.com",
            "user@[127.0.0.1]",
            "\"quoted\"@example.com",
            "üser@example.com",
            "user@exämple.com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_rejects_non_strings(self):
        for v in [None, 42, b"user@example.com", ["user@example.com"]]:
            with self.subTest(v=v):
                self.assertFalse(is_valid_email(v))

    def test_rejects_overlong_total(self):
        local = "a" * 64
        domain = ".".join(["a" * 63] * 4)  # 255 chars
        self.assertFalse(is_valid_email(local + "@" + domain))


if __name__ == "__main__":
    unittest.main()
