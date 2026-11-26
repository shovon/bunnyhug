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
        self.conn.commit()

    def tearDown(self):
        self.conn.close()

    def test_returns_matching_row(self):
        row = get_user(self.conn, "alice")
        self.assertEqual(row, (1, "alice", "a@example.com"))

    def test_returns_none_when_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_is_case_sensitive_exact_match(self):
        self.assertIsNone(get_user(self.conn, "ALICE"))

    def test_injection_attempt_is_inert(self):
        self.assertIsNone(get_user(self.conn, "' OR '1'='1"))
        self.assertIsNone(get_user(self.conn, "alice' --"))
        # Table must survive a hostile payload.
        self.assertEqual(get_user(self.conn, "bob"), (2, "bob", "b@example.com"))


if __name__ == "__main__":
    unittest.main()
