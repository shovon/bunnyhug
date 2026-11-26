import unittest

from emailval import is_valid_email


class IsValidEmailTest(unittest.TestCase):
    def test_valid(self):
        for s in [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'brien@example.com",
            "a@b.co",
            "x_y-z@my-host.example.com",
            "a" * 64 + "@example.com",
        ]:
            self.assertTrue(is_valid_email(s), s)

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
            "user@example.123",
            "user@[127.0.0.1]",
            "user name@example.com",
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "us\"er@example.com",
            "üser@example.com",
            "a" * 65 + "@example.com",
            "user@" + "a" * 64 + ".com",
            "a@" + ".".join(["a" * 60] * 5) + ".com",
        ]:
            self.assertFalse(is_valid_email(s), repr(s))

    def test_non_strings(self):
        for v in [None, 123, b"user@example.com", ["user@example.com"]]:
            self.assertFalse(is_valid_email(v), repr(v))


if __name__ == "__main__":
    unittest.main()
