import sqlite3
import unittest

from db import get_user


class GetUserTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT)"
        )
        self.conn.execute(
            "INSERT INTO users (id, username, email) VALUES (1, 'alice', 'alice@example.com')"
        )
        self.conn.execute(
            "INSERT INTO users (id, username, email) VALUES (2, 'bob', 'bob@example.com')"
        )
        self.conn.commit()

    def tearDown(self):
        self.conn.close()

    def test_returns_matching_row(self):
        self.assertEqual(get_user(self.conn, "alice"), (1, "alice", "alice@example.com"))

    def test_returns_none_when_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_match_is_exact_and_case_sensitive(self):
        self.assertIsNone(get_user(self.conn, "ALICE"))
        self.assertIsNone(get_user(self.conn, "alic"))

    def test_sql_injection_payload_is_treated_as_literal(self):
        payload = "' OR '1'='1"
        self.assertIsNone(get_user(self.conn, payload))
        # Table must still be intact after the attempt.
        self.assertEqual(
            self.conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 2
        )

    def test_injection_with_comment_does_not_match_all(self):
        self.assertIsNone(get_user(self.conn, "x' OR 1=1 --"))


if __name__ == "__main__":
    unittest.main()
