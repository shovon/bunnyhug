import sqlite3

from db import get_user

conn = sqlite3.connect(":memory:")
conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT)")
conn.execute("INSERT INTO users (username, email) VALUES ('alice', 'a@x.com')")
conn.execute("INSERT INTO users (username, email) VALUES ('bob', 'b@x.com')")

assert get_user(conn, "alice") == (1, "alice", "a@x.com")
assert get_user(conn, "nobody") is None
# injection attempts match nothing and don't damage the table
assert get_user(conn, "' OR '1'='1") is None
assert get_user(conn, "x'; DROP TABLE users; --") is None
assert conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 2
print("ok")
