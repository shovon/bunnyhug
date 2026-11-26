import sqlite3

from db import get_user


def make():
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)")
    conn.execute("INSERT INTO users (username, email) VALUES ('alice', 'a@x.com')")
    conn.execute("INSERT INTO users (username, email) VALUES ('bob', 'b@x.com')")
    return conn


def test_found():
    assert get_user(make(), "alice") == (1, "alice", "a@x.com")


def test_missing():
    assert get_user(make(), "carol") is None


def test_injection_is_inert():
    conn = make()
    assert get_user(conn, "' OR '1'='1") is None
    assert get_user(conn, "alice' --") is None
    assert get_user(conn, "x'; DROP TABLE users; --") is None
    assert get_user(conn, "alice") is not None  # table survived
