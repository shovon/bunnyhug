import sqlite3

from db import get_user


def test_get_user():
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)")
    conn.execute("INSERT INTO users (username, email) VALUES ('alice', 'a@x.com')")
    assert get_user(conn, "alice") == (1, "alice", "a@x.com")
    assert get_user(conn, "bob") is None
    assert get_user(conn, "' OR '1'='1") is None  # injection attempt matches nothing
