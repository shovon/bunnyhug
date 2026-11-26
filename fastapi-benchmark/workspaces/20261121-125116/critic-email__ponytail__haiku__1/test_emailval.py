import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_valid(self):
        for s in ["user@example.com", "first.last+tag@sub.example.co.uk",
                  "a_b-c@my-domain.io", "x@ex.org"]:
            with self.subTest(s=s):
                self.assertTrue(is_valid_email(s))

    def test_invalid(self):
        for s in ["", "plain", "@example.com", "user@", "user@localhost",
                  "user@@example.com", "a@b@example.com", ".user@example.com",
                  "user.@example.com", "us..er@example.com", "user@-ex.com",
                  "user@ex-.com", "user@ex..com", "user@example.c", "user@exa mple.com",
                  "user@example.com\n", " user@example.com", "us er@example.com",
                  "u" * 65 + "@example.com", None, 123]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_length_limits(self):
        long_label = "a" * 63
        self.assertTrue(is_valid_email(f"u@{long_label}.com"))
        self.assertFalse(is_valid_email(f"u@{'a' * 64}.com"))
        self.assertFalse(is_valid_email("u@" + ".".join([long_label] * 4) + ".com"))


if __name__ == "__main__":
    unittest.main()
