import sqlite3

from db import get_user


def make_conn():
    conn = sqlite3.connect(":memory:")
    conn.execute(
        "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT)"
    )
    conn.execute(
        "INSERT INTO users (username, email) VALUES (?, ?)",
        ("alice", "alice@example.com"),
    )
    conn.execute(
        "INSERT INTO users (username, email) VALUES (?, ?)",
        ("bob", "bob@example.com"),
    )
    conn.commit()
    return conn


def test_returns_matching_row():
    conn = make_conn()
    assert get_user(conn, "alice") == (1, "alice", "alice@example.com")


def test_returns_none_when_missing():
    conn = make_conn()
    assert get_user(conn, "carol") is None


def test_is_case_sensitive_exact_match():
    conn = make_conn()
    assert get_user(conn, "ALICE") is None
    assert get_user(conn, "ali") is None


def test_sql_injection_payload_is_treated_as_literal():
    conn = make_conn()
    assert get_user(conn, "' OR '1'='1") is None
    assert get_user(conn, "alice' --") is None
    # The table must be intact after the attempts.
    assert get_user(conn, "bob") == (2, "bob", "bob@example.com")
