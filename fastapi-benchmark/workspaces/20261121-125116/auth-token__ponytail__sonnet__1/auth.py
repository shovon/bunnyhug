import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or '.' not in token:
        return None
    user_id, sig = token.rsplit('.', 1)  # signature is hex, so the last dot is the separator
    expected = make_token(user_id, secret).rsplit('.', 1)[1]
    # compare_digest raises on non-ASCII str, so compare bytes
    if hmac.compare_digest(sig.encode(), expected.encode()):
        return user_id
    return None


if __name__ == '__main__':
    t = make_token('42', 's')
    assert verify_token(t, 's') == '42'
    assert verify_token(t, 'other') is None
    assert verify_token('43.' + t.split('.')[1], 's') is None
    assert verify_token('42.' + 'é' * 64, 's') is None
    assert verify_token('nodot', 's') is None
    assert verify_token(None, 's') is None
