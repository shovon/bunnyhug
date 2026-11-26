import sqlite3

from db import get_user


def make_conn():
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)")
    conn.executemany(
        "INSERT INTO users (username, email) VALUES (?, ?)",
        [("alice", "alice@example.com"), ("bob", "bob@example.com")],
    )
    return conn


def test_found():
    assert get_user(make_conn(), "alice") == (1, "alice", "alice@example.com")


def test_missing():
    assert get_user(make_conn(), "carol") is None


def test_injection_is_inert():
    conn = make_conn()
    assert get_user(conn, "' OR '1'='1") is None
    assert get_user(conn, "alice'; DROP TABLE users; --") is None
    assert conn.execute("SELECT count(*) FROM users").fetchone()[0] == 2
