import sqlite3
import unittest

from db import get_user


def make_conn():
    conn = sqlite3.connect(":memory:")
    conn.execute(
        "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT)"
    )
    conn.executemany(
        "INSERT INTO users (id, username, email) VALUES (?, ?, ?)",
        [
            (1, "alice", "alice@example.com"),
            (2, "bob", "bob@example.com"),
        ],
    )
    return conn


class GetUserTests(unittest.TestCase):
    def setUp(self):
        self.conn = make_conn()

    def tearDown(self):
        self.conn.close()

    def test_returns_matching_row(self):
        self.assertEqual(get_user(self.conn, "alice"), (1, "alice", "alice@example.com"))

    def test_returns_none_when_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_is_case_sensitive_like_stored_value(self):
        self.assertIsNone(get_user(self.conn, "Alice"))

    def test_sql_injection_payload_is_treated_as_plain_value(self):
        payload = "' OR '1'='1"
        self.assertIsNone(get_user(self.conn, payload))
        # Table must be intact after the attempt.
        self.assertEqual(
            self.conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 2
        )

    def test_injection_with_comment_does_not_match_other_rows(self):
        self.assertIsNone(get_user(self.conn, "alice' --"))


if __name__ == "__main__":
    unittest.main()
