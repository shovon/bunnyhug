import sqlite3

from db import get_user


def make_conn():
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)")
    conn.execute("INSERT INTO users (username, email) VALUES ('alice', 'a@example.com')")
    conn.execute("INSERT INTO users (username, email) VALUES ('bob', 'b@example.com')")
    conn.commit()
    return conn


def test_found():
    conn = make_conn()
    assert get_user(conn, "alice") == (1, "alice", "a@example.com")


def test_missing_returns_none():
    conn = make_conn()
    assert get_user(conn, "carol") is None


def test_injection_string_is_inert():
    conn = make_conn()
    assert get_user(conn, "x' OR '1'='1") is None
    assert get_user(conn, "alice' --") is None
    # table must survive the attempt
    assert get_user(conn, "bob") == (2, "bob", "b@example.com")


if __name__ == "__main__":
    test_found()
    test_missing_returns_none()
    test_injection_string_is_inert()
    print("ok")
