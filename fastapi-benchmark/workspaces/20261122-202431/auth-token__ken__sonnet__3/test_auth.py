from auth import make_token, verify_token

t = make_token("alice", "s3cret")
assert verify_token(t, "s3cret") == "alice"
assert verify_token(t, "other") is None
assert verify_token("bob" + t[len("alice"):], "s3cret") is None  # swapped user
assert verify_token(t[:-1] + ("0" if t[-1] != "0" else "1"), "s3cret") is None
assert verify_token(t.upper(), "s3cret") is None
assert verify_token("alice.", "s3cret") is None
assert verify_token(".", "s3cret") is None
assert verify_token("", "s3cret") is None
assert verify_token("nodot", "s3cret") is None
assert verify_token("alice.éé", "s3cret") is None  # non-ASCII sig
assert verify_token(None, "s3cret") is None
assert verify_token(b"alice.x", "s3cret") is None
d = make_token("a.b", "k")  # dotted user_id round-trips
assert verify_token(d, "k") == "a.b"
print("ok")
