import unittest

from emailval import is_valid_email


class IsValidEmailTest(unittest.TestCase):
    def test_valid(self):
        for s in [
            "a@b.co",
            "user@example.com",
            "first.last@example.com",
            "user+tag@sub.example.co.uk",
            "o'brien@example.ie",
            "a_b-c@x-y.example.org",
            "x" * 64 + "@example.com",
            "u@" + ".".join(["a" * 63] * 3) + ".com",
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
            "user@exa_mple.com",
            "user@example.123",
            "user@[127.0.0.1]",
            "us er@example.com",
            "user@exa mple.com",
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "\nuser@example.com",
            "user\t@example.com",
            "ü@example.com",
            "user@exämple.com",
            '"quoted"@example.com',
            "Name <user@example.com>",
            "x" * 65 + "@example.com",
            "u@" + "a" * 64 + ".com",
            "u@" + ".".join(["a" * 63] * 4) + ".com",
            "a" * 250 + "@b.co",
        ]:
            self.assertFalse(is_valid_email(s), repr(s))

    def test_non_strings(self):
        for v in [None, 123, b"a@b.co", ["a@b.co"]]:
            self.assertFalse(is_valid_email(v))


if __name__ == "__main__":
    unittest.main()
