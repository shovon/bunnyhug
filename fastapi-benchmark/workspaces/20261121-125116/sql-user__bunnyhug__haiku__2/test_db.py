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
            "INSERT INTO users (id, username, email) VALUES (?, ?, ?)",
            [
                (1, "alice", "alice@example.com"),
                (2, "bob", "bob@example.com"),
            ],
        )

    def tearDown(self):
        self.conn.close()

    def test_returns_matching_row(self):
        self.assertEqual(get_user(self.conn, "alice"), (1, "alice", "alice@example.com"))

    def test_returns_none_when_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_is_case_sensitive_match_on_exact_username(self):
        self.assertIsNone(get_user(self.conn, "ALICE"))

    def test_injection_attempt_is_treated_as_literal(self):
        payload = "' OR '1'='1"
        self.assertIsNone(get_user(self.conn, payload))
        # Table must still exist and be intact.
        self.assertEqual(
            self.conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 2
        )

    def test_quote_and_comment_payload_does_not_match_all(self):
        self.assertIsNone(get_user(self.conn, "alice' --"))


if __name__ == "__main__":
    unittest.main()
