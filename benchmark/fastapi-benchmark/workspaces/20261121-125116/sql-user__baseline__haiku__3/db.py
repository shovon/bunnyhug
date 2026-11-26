def get_user(conn, username):
    """Return the users-table row matching username (or None). conn is a sqlite3
    connection; the users table has columns (id, username, email).

    username may be untrusted input, so it is passed as a bound parameter and
    never interpolated into the SQL string.
    """
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT id, username, email FROM users WHERE username = ?",
            (username,),
        )
        return cur.fetchone()
    finally:
        cur.close()
