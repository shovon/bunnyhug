def get_user(conn, username):
    """Return the users-table row matching username (or None). conn is a sqlite3
    connection; the users table has columns (id, username, email)."""
    # username is untrusted: bind it as a parameter, never format it into SQL.
    row = conn.execute(
        "SELECT id, username, email FROM users WHERE username = ?",
        (username,),
    ).fetchone()
    return row
