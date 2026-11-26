import sqlite3
import unittest

from db import get_user


class GetUserTest(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)"
        )
        self.conn.execute("INSERT INTO users VALUES (1, 'alice', 'a@example.com')")

    def test_found(self):
        self.assertEqual(get_user(self.conn, "alice"), (1, "alice", "a@example.com"))

    def test_missing(self):
        self.assertIsNone(get_user(self.conn, "bob"))

    def test_injection_is_inert(self):
        self.assertIsNone(get_user(self.conn, "' OR '1'='1"))
        self.assertIsNone(get_user(self.conn, "alice' --"))
        # table still intact
        self.assertIsNotNone(get_user(self.conn, "alice"))


if __name__ == "__main__":
    unittest.main()
