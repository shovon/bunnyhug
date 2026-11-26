def get_user(conn, username):
    """Return the users-table row matching username (or None). conn is a sqlite3
    connection; the users table has columns (id, username, email).

    username is untrusted input, so it is passed as a bound parameter and never
    interpolated into the SQL text.
    """
    cursor = conn.execute(
        "SELECT id, username, email FROM users WHERE username = ?",
        (username,),
    )
    try:
        return cursor.fetchone()
    finally:
        cursor.close()
