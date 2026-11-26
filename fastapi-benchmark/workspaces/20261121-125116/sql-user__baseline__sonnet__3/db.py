def get_user(conn, username):
    """Return the users-table row matching username (or None). conn is a sqlite3
    connection; the users table has columns (id, username, email).

    The username is untrusted, so it is passed as a bound parameter and never
    interpolated into the SQL string.
    """
    cur = conn.execute(
        "SELECT id, username, email FROM users WHERE username = ?",
        (username,),
    )
    try:
        return cur.fetchone()
    finally:
        cur.close()
