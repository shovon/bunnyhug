import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    # signature is hex (no dots), so split on the last dot; user_id may contain dots
    user_id, dot, sig = token.rpartition('.')
    if not dot or not user_id:
        return None
    want = make_token(user_id, secret).rpartition('.')[2]
    # compare bytes: compare_digest raises TypeError on non-ASCII str
    if hmac.compare_digest(want.encode(), sig.encode()):
        return user_id
    return None


if __name__ == '__main__':
    t = make_token('alice', 's3')
    assert verify_token(t, 's3') == 'alice'
    assert verify_token(t, 'other') is None
    assert verify_token('bob' + t[5:], 's3') is None          # tampered id
    assert verify_token(t[:-1] + ('0' if t[-1] != '0' else '1'), 's3') is None
    assert verify_token(t.upper(), 's3') is None
    assert verify_token('alice.', 's3') is None
    assert verify_token('.' + t.split('.')[1], 's3') is None
    assert verify_token('nodot', 's3') is None
    assert verify_token('alice.é', 's3') is None
    assert verify_token(None, 's3') is None
    assert verify_token(make_token('a.b', 's3'), 's3') == 'a.b'
