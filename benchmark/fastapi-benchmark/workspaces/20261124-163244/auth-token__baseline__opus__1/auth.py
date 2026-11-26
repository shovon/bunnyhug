import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # Split on the last dot: the signature is hex and never contains '.',
    # whereas user_id might.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id or not sig:
        return None
    try:
        expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
        # Constant-time comparison to avoid timing attacks.
        if hmac.compare_digest(expected.encode('ascii'), sig.encode('utf-8')):
            return user_id
    except (UnicodeEncodeError, ValueError):
        return None
    return None
