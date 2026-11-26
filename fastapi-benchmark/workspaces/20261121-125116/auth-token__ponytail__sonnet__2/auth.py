import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    # rpartition: the hex signature has no dots, so a dotted user_id still splits right
    user_id, dot, sig = token.rpartition('.')
    if not dot or not user_id:
        return None
    expected = make_token(user_id, secret).rpartition('.')[2]
    # bytes compare: str compare_digest raises on non-ASCII input from clients
    if hmac.compare_digest(sig.encode(), expected.encode()):
        return user_id
    return None


assert verify_token(make_token('42', 's'), 's') == '42'
assert verify_token(make_token('a.b', 's'), 's') == 'a.b'
assert verify_token(make_token('42', 's'), 'other') is None
assert verify_token('43.' + make_token('42', 's').split('.')[1], 's') is None
assert all(verify_token(t, 's') is None for t in ['', 'x', '.', '42.', '.abc', '42.é', None, b'42.x'])
