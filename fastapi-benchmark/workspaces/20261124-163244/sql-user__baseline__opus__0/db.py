def get_user(conn, username):
    """Return the users-table row matching username (or None). conn is a sqlite3
    connection; the users table has columns (id, username, email)."""
    # username is untrusted input: always bind it as a parameter, never
    # interpolate it into the SQL string.
    if not isinstance(username, str):
        return None
    cur = conn.execute(
        "SELECT id, username, email FROM users WHERE username = ?",
        (username,),
    )
    try:
        return cur.fetchone()
    finally:
        cur.close()
