import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # signature is hex, never contains '.', so split from the right
    user_id, dot, sig = token.rpartition('.')
    if not dot or not user_id:
        return None
    want = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # bytes compare: str compare_digest raises on non-ASCII input
    if not hmac.compare_digest(sig.encode(), want.encode()):
        return None
    return user_id
