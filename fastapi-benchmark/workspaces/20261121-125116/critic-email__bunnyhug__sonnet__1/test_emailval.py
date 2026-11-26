import unittest

from emailval import is_valid_email


class IsValidEmailTest(unittest.TestCase):
    def test_valid(self):
        for s in [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'brien@example.ie",
            "a@b.co",
            "x_y-z@my-host.example.com",
            "1234@example.com",
        ]:
            with self.subTest(s=s):
                self.assertTrue(is_valid_email(s))

    def test_invalid(self):
        for s in [
            "",
            "plain",
            "@example.com",
            "user@",
            "user@example",
            "user@@example.com",
            "a@b@example.com",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "user@.example.com",
            "user@example..com",
            "user@example.com.",
            "user@-example.com",
            "user@example-.com",
            "user@exa_mple.com",
            "user name@example.com",
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "user@example.123",
            "user@[127.0.0.1]",
            '"quoted"@example.com',
            "üser@example.com",
            "user@exämple.com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_non_strings(self):
        for v in [None, 123, b"a@b.com", ["a@b.com"]]:
            with self.subTest(v=v):
                self.assertFalse(is_valid_email(v))

    def test_length_limits(self):
        self.assertTrue(is_valid_email("a" * 64 + "@example.com"))
        self.assertFalse(is_valid_email("a" * 65 + "@example.com"))
        self.assertTrue(is_valid_email("a@" + "b" * 63 + ".com"))
        self.assertFalse(is_valid_email("a@" + "b" * 64 + ".com"))
        long_domain = ".".join(["b" * 63] * 4)  # 255 chars
        self.assertFalse(is_valid_email("a@" + long_domain))


if __name__ == "__main__":
    unittest.main()
