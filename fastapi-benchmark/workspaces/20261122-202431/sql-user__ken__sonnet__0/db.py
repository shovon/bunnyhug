def get_user(conn, username):
    """Return the users-table row matching username (or None). conn is a sqlite3
    connection; the users table has columns (id, username, email)."""
    # Parameter binding: username is untrusted and never touches the SQL text.
    return conn.execute(
        "SELECT id, username, email FROM users WHERE username = ?",
        (username,),
    ).fetchone()
