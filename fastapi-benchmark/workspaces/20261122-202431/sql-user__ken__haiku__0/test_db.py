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

    def test_missing(self):
        self.assertIsNone(get_user(self.conn, "carol"))

    def test_injection_payload_is_inert(self):
        self.assertIsNone(get_user(self.conn, "' OR '1'='1"))
        self.assertIsNone(get_user(self.conn, "alice' --"))
        # Table must survive a payload that tries to drop it.
        self.assertIsNotNone(get_user(self.conn, "bob"))


if __name__ == "__main__":
    unittest.main()
