import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    # rpartition: the hex signature never contains '.', but user_id might
    user_id, sep, sig = token.rpartition('.')
    if not sep:
        return None
    expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # compare bytes: compare_digest raises TypeError on non-ASCII str
    if hmac.compare_digest(expected.encode(), sig.encode()):
        return user_id
    return None
