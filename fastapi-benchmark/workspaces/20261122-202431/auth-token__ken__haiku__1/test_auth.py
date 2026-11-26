from auth import make_token, verify_token

SECRET = 'k1'

# round trip
assert verify_token(make_token('alice', SECRET), SECRET) == 'alice'
assert verify_token(make_token('a.b', SECRET), SECRET) == 'a.b'  # dotted user_id

# wrong secret
assert verify_token(make_token('alice', SECRET), 'other') is None

# tampered user_id, tampered signature, missing signature, no separator
tok = make_token('alice', SECRET)
sig = tok.rsplit('.', 1)[1]
assert verify_token('bob.' + sig, SECRET) is None
assert verify_token('alice.' + '0' * len(sig), SECRET) is None
assert verify_token('alice.', SECRET) is None
assert verify_token('alice', SECRET) is None
assert verify_token('', SECRET) is None

# non-ASCII signature must not raise
assert verify_token('alice.é', SECRET) is None

# non-string input from untrusted clients
assert verify_token(None, SECRET) is None
assert verify_token(b'alice.' + sig.encode(), SECRET) is None
