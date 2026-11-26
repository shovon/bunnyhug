import unittest

from emailval import is_valid_email


class TestEmail(unittest.TestCase):
    def test_valid(self):
        for s in [
            "a@b.co",
            "user.name+tag@example.com",
            "o'brien@sub.example.org",
            "x_y-z@my-host.example.io",
            "a@xn--p1ai.xn--p1ai",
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
            "user@-example.com",
            "user@example-.com",
            "user@exa_mple.com",
            "user@example..com",
            "user@example.com.",
            "user@example.c",
            "user@example.123",
            "user@[127.0.0.1]",
            "user name@example.com",
            " user@example.com",
            "user@example.com\n",
            "user@example.com ",
            '"quoted"@example.com',
            "üser@example.com",
            "user@exämple.com",
            "a" * 65 + "@example.com",
            "a@" + "b" * 64 + ".com",
            "a@" + ".".join(["b" * 60] * 5) + ".com",
            None,
            123,
            b"a@b.co",
        ]:
            self.assertFalse(is_valid_email(s), repr(s))


if __name__ == "__main__":
    unittest.main()
