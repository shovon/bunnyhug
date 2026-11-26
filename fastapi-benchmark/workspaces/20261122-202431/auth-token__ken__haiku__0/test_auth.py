from auth import make_token, verify_token

SECRET = 'k3y'

# Round trip, including a user_id that contains a dot.
assert verify_token(make_token(42, SECRET), SECRET) == '42'
assert verify_token(make_token('a.b', SECRET), SECRET) == 'a.b'

# Wrong secret.
assert verify_token(make_token(42, SECRET), 'other') is None

# Tampered user_id or signature.
tok = make_token(42, SECRET)
uid, sig = tok.split('.')
assert verify_token(f'43.{sig}', SECRET) is None
assert verify_token(f'{uid}.{"0" * len(sig)}', SECRET) is None
assert verify_token(f'{uid}.{sig[:-1]}', SECRET) is None

# Malformed input from untrusted clients.
assert verify_token('', SECRET) is None
assert verify_token('nodot', SECRET) is None
assert verify_token('42.', SECRET) is None
assert verify_token('.', SECRET) is None
assert verify_token('42.éé', SECRET) is None
assert verify_token(None, SECRET) is None
assert verify_token(b'42.' + sig.encode(), SECRET) is None
