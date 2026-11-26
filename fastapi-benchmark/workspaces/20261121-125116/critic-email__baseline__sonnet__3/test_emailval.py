import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_valid(self):
        for s in [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@example.com",
            "o'brien@example.ie",
            "a@b.io",
            "x_y-z@sub.domain-name.org",
            "user@xn--bcher-kva.example",
            "u@example.xn--p1ai",
            "a" * 64 + "@example.com",
        ]:
            self.assertTrue(is_valid_email(s), s)

    def test_invalid(self):
        for s in [
            "",
            "plainaddress",
            "@example.com",
            "user@",
            "user@@example.com",
            "a@b@example.com",
            "user@localhost",
            "user@example",
            "user@example.c",
            "user@example.123",
            "user@192.168.0.1",
            "user@[192.168.0.1]",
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
            "user@example.com\nBcc: x@y.com",
            '"quoted"@example.com',
            "Name <user@example.com>",
            "üser@example.com",
            "user@exämple.com",
            "a" * 65 + "@example.com",
            "user@" + "a" * 64 + ".com",
            "user@" + ".".join(["a" * 60] * 5) + ".com",
        ]:
            self.assertFalse(is_valid_email(s), repr(s))

    def test_non_strings(self):
        for v in [None, 123, b"user@example.com", ["user@example.com"]]:
            self.assertFalse(is_valid_email(v))


if __name__ == "__main__":
    unittest.main()
