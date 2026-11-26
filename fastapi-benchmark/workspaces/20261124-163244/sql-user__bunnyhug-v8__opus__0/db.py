import sqlite3
from typing import Any, Optional


def get_user(conn: sqlite3.Connection, username: str) -> Optional[Any]:
    """Return the users-table row matching username (or None). conn is a sqlite3
    connection; the users table has columns (id, username, email)."""
    if not isinstance(username, str):
        raise TypeError("username must be a str")
    cur = conn.execute(
        "SELECT id, username, email FROM users WHERE username = ?",
        (username,),
    )
    return cur.fetchone()
