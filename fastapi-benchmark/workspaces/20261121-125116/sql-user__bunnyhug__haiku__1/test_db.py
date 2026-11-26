import sqlite3
import unittest

from db import get_user


def make_conn():
    conn = sqlite3.connect(":memory:")
    conn.execute(
        "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT)"
    )
    conn.executemany(
        "INSERT INTO users (username, email) VALUES (?, ?)",
        [("alice", "alice@example.com"), ("bob", "bob@example.com")],
    )
    return conn


class GetUserTests(unittest.TestCase):
    def setUp(self):
        self.conn = make_conn()

    def tearDown(self):
        self.conn.close()

    def test_returns_matching_row(self):
        self.assertEqual(
            get_user(self.conn, "alice"),
            (1, "alice", "alice@example.com"),
        )

    def test_returns_none_when_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_is_case_sensitive_match_on_exact_username(self):
        self.assertIsNone(get_user(self.conn, "ALICE"))
        self.assertIsNone(get_user(self.conn, "alice "))

    def test_sql_injection_payload_is_treated_as_literal(self):
        payload = "' OR '1'='1"
        self.assertIsNone(get_user(self.conn, payload))
        # Table must still be intact.
        self.assertEqual(get_user(self.conn, "bob")[1], "bob")

    def test_injection_attempt_cannot_drop_table(self):
        get_user(self.conn, "x'; DROP TABLE users; --")
        self.assertEqual(get_user(self.conn, "alice")[1], "alice")

    def test_empty_string_does_not_match_anything(self):
        self.assertIsNone(get_user(self.conn, ""))


if __name__ == "__main__":
    unittest.main()
