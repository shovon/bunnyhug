import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # rsplit: the hex signature has no dots, a user_id might.
    user_id, dot, sig = token.rpartition('.')
    if not dot or not user_id:
        return None
    want = make_token(user_id, secret).rpartition('.')[2]
    # bytes compare: str compare_digest raises on non-ASCII; constant time vs timing leaks.
    if not hmac.compare_digest(sig.encode(), want.encode()):
        return None
    return user_id


if __name__ == '__main__':
    s = 'k'
    t = make_token('alice', s)
    assert verify_token(t, s) == 'alice'
    assert verify_token(make_token('a.b', s), s) == 'a.b'
    assert verify_token(t, 'other') is None
    assert verify_token(t.replace('alice', 'bob'), s) is None
    assert verify_token(t[:-1] + ('0' if t[-1] != '0' else '1'), s) is None
    for bad in ['', 'alice', 'alice.', '.sig', t + 'x', 'é.é', None, 5, b'alice.x']:
        assert verify_token(bad, s) is None, bad
    print('ok')
