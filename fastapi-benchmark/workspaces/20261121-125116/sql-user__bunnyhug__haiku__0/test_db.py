import sqlite3
import unittest

from db import get_user


def make_conn():
    conn = sqlite3.connect(":memory:")
    conn.execute(
        "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, email TEXT)"
    )
    conn.executemany(
        "INSERT INTO users (id, username, email) VALUES (?, ?, ?)",
        [
            (1, "alice", "alice@example.com"),
            (2, "bob", "bob@example.com"),
            (3, "Alice", "upper@example.com"),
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

    def test_lookup_is_case_sensitive(self):
        self.assertEqual(get_user(self.conn, "Alice"), (3, "Alice", "upper@example.com"))

    def test_sql_injection_payload_is_treated_as_literal(self):
        self.assertIsNone(get_user(self.conn, "' OR '1'='1"))
        self.assertIsNone(get_user(self.conn, "x' OR 1=1 --"))

    def test_payload_does_not_alter_table(self):
        get_user(self.conn, "'; DROP TABLE users; --")
        count = self.conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        self.assertEqual(count, 3)

    def test_empty_string_username(self):
        self.assertIsNone(get_user(self.conn, ""))


if __name__ == "__main__":
    unittest.main()
