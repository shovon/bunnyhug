import sqlite3
import unittest

from db import get_user


class GetUserTest(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)"
        )
        self.conn.execute(
            "INSERT INTO users (username, email) VALUES ('alice', 'a@example.com')"
        )
        self.conn.execute(
            "INSERT INTO users (username, email) VALUES ('bob', 'b@example.com')"
        )

    def tearDown(self):
        self.conn.close()

    def test_found(self):
        self.assertEqual(get_user(self.conn, "alice"), (1, "alice", "a@example.com"))

    def test_missing_returns_none(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_sql_injection_is_inert(self):
        payload = "x' OR '1'='1"
        self.assertIsNone(get_user(self.conn, payload))
        # Table must survive the attempt.
        self.assertEqual(get_user(self.conn, "bob"), (2, "bob", "b@example.com"))


if __name__ == "__main__":
    unittest.main()
