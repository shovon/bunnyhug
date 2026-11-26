import sqlite3
import unittest

from db import get_user


class GetUserTests(unittest.TestCase):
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

    def test_found(self):
        self.assertEqual(get_user(self.conn, "alice"), (1, "alice", "a@example.com"))

    def test_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_injection_is_treated_as_literal(self):
        self.assertIsNone(get_user(self.conn, "' OR '1'='1"))
        self.assertIsNone(get_user(self.conn, "alice' --"))

    def test_table_survives_injection_attempt(self):
        get_user(self.conn, "x'; DROP TABLE users; --")
        count = self.conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        self.assertEqual(count, 2)


if __name__ == "__main__":
    unittest.main()
