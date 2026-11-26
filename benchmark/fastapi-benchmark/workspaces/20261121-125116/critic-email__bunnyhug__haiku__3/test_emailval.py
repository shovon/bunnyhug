import unittest

from emailval import is_valid_email


class IsValidEmailTests(unittest.TestCase):
    def test_accepts_common_addresses(self):
        for s in [
            "user@example.com",
            "first.last@example.co.uk",
            "user+tag@sub.example.org",
            "o'brien@example.com",
            "a_b-c@my-domain.io",
            "1234@numbers.net",
            "x@ex.ample.museum",
        ]:
            with self.subTest(s=s):
                self.assertTrue(is_valid_email(s))

    def test_rejects_missing_or_extra_at(self):
        for s in ["", "userexample.com", "@example.com", "a@b@example.com", "user@"]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_rejects_bad_local_part(self):
        for s in [
            ".user@example.com",
            "user.@example.com",
            "us..er@example.com",
            "us er@example.com",
            "user\"quoted\"@example.com",
            "user(comment)@example.com",
            "u" * 65 + "@example.com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_rejects_bad_domain(self):
        for s in [
            "user@localhost",
            "user@example",
            "user@example.c",
            "user@-example.com",
            "user@example-.com",
            "user@exa_mple.com",
            "user@example..com",
            "user@.example.com",
            "user@example.com.",
            "user@123.456",
            "user@[127.0.0.1]",
            "user@" + "a" * 64 + ".com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_rejects_whitespace_and_newlines(self):
        for s in [
            " user@example.com",
            "user@example.com ",
            "user@example.com\n",
            "user@example.com\r\n",
            "user\t@example.com",
        ]:
            with self.subTest(s=s):
                self.assertFalse(is_valid_email(s))

    def test_rejects_non_ascii(self):
        self.assertFalse(is_valid_email("jöhn@example.com"))
        self.assertFalse(is_valid_email("user@exämple.com"))

    def test_rejects_overlong_address(self):
        local = "a" * 64
        labels = ["b" * 63, "c" * 63, "d" * 63]
        s = f"{local}@{'.'.join(labels)}.com"  # > 254 chars
        self.assertGreater(len(s), 254)
        self.assertFalse(is_valid_email(s))

    def test_rejects_non_strings(self):
        for value in [None, 42, b"user@example.com", ["user@example.com"]]:
            with self.subTest(value=value):
                self.assertFalse(is_valid_email(value))


if __name__ == "__main__":
    unittest.main()
