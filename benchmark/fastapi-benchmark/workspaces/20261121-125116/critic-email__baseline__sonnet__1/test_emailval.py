import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_valid(self):
        for s in [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'brien@example.ie",
            "a@b.co",
            "x_y-z@my-host.example.com",
            "user@xn--bcher-kva.example",
            "a" * 64 + "@example.com",
        ]:
            self.assertTrue(is_valid_email(s), s)

    def test_invalid(self):
        for s in [
            "",
            "plain",
            "@example.com",
            "user@",
            "user@@example.com",
            "a@b@example.com",
            "user@example",
            "user@.example.com",
            "user@example..com",
            "user@example.com.",
            "user@-example.com",
            "user@example-.com",
            "user@example.c",
            "user@example.123",
            "user@[127.0.0.1]",
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "us er@example.com",
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "user@exa_mple.com",
            "üser@example.com",
            "user@exämple.com",
            '"quoted"@example.com',
            "a" * 65 + "@example.com",
            "user@" + "a" * 64 + ".com",
            "a@" + ("a" * 60 + ".") * 4 + "com",
        ]:
            self.assertFalse(is_valid_email(s), repr(s))

    def test_non_string(self):
        for v in [None, 123, b"user@example.com", ["user@example.com"]]:
            self.assertFalse(is_valid_email(v))


if __name__ == "__main__":
    unittest.main()
