import sqlite3
import unittest

from db import get_user


class GetUserTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT)"
        )
        self.conn.executemany(
            "INSERT INTO users (username, email) VALUES (?, ?)",
            [("alice", "alice@example.com"), ("bob", "bob@example.com")],
        )
        self.conn.commit()

    def tearDown(self):
        self.conn.close()

    def test_returns_matching_row(self):
        row = get_user(self.conn, "alice")
        self.assertEqual(row, (1, "alice", "alice@example.com"))

    def test_returns_none_when_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_username_is_case_sensitive_match_by_value(self):
        self.assertIsNone(get_user(self.conn, "ALICE"))

    def test_sql_injection_attempt_is_treated_as_literal(self):
        payload = "' OR '1'='1"
        self.assertIsNone(get_user(self.conn, payload))
        # Table must still be intact.
        count = self.conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        self.assertEqual(count, 2)


if __name__ == "__main__":
    unittest.main()
