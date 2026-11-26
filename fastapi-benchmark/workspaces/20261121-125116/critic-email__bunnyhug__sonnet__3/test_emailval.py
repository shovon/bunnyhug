import unittest

from emailval import is_valid_email


class TestIsValidEmail(unittest.TestCase):
    def test_valid(self):
        for s in [
            "a@b.co",
            "user@example.com",
            "first.last@example.com",
            "user+tag@sub.example.co.uk",
            "o'brien@example.ie",
            "x_y-z@my-host.example.org",
            "a" * 64 + "@example.com",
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
            "user@-example.com",
            "user@example-.com",
            "user@exa_mple.com",
            "user@example..com",
            "user@example.com.",
            "user@example.123",
            "user@[127.0.0.1]",
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "us er@example.com",
            '"quoted"@example.com',
            "üser@example.com",
            "a" * 65 + "@example.com",
            "user@" + "a" * 64 + ".com",
            "a@" + ".".join(["a" * 60] * 5) + ".com",
            None,
            123,
            b"user@example.com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))


if __name__ == "__main__":
    unittest.main()
