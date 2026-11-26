import sqlite3

from db import get_user


def _conn():
    c = sqlite3.connect(":memory:")
    c.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)")
    c.executemany(
        "INSERT INTO users (username, email) VALUES (?, ?)",
        [("alice", "a@example.com"), ("bob", "b@example.com")],
    )
    return c


def test_found():
    assert get_user(_conn(), "alice") == (1, "alice", "a@example.com")


def test_missing():
    assert get_user(_conn(), "carol") is None


def test_injection_is_inert():
    c = _conn()
    assert get_user(c, "' OR '1'='1") is None
    assert get_user(c, "alice'; DROP TABLE users; --") is None
    assert get_user(c, "bob") == (2, "bob", "b@example.com")
