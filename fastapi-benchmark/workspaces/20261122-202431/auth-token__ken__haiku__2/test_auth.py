from auth import make_token, verify_token

SECRET = 'k1'

# round trip, including user ids with dots
assert verify_token(make_token(42, SECRET), SECRET) == '42'
assert verify_token(make_token('a.b.c', SECRET), SECRET) == 'a.b.c'

# wrong secret
assert verify_token(make_token(42, SECRET), 'other') is None

# tampered user_id, tampered signature, malformed
tok = make_token(42, SECRET)
uid, sig = tok.rsplit('.', 1)
assert verify_token(f'43.{sig}', SECRET) is None
assert verify_token(f'{uid}.{"0" * len(sig)}', SECRET) is None
assert verify_token('42', SECRET) is None
assert verify_token('.' + sig, SECRET) is None
assert verify_token('', SECRET) is None

# untrusted input types / encodings must not raise
assert verify_token(None, SECRET) is None
assert verify_token(b'42.' + sig.encode(), SECRET) is None
assert verify_token('42.éé', SECRET) is None
