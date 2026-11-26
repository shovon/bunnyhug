import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    # The signature is hex (no dots), so split on the last dot; user_id may contain dots.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # Constant-time comparison; encode to bytes so non-ASCII input cannot raise TypeError.
    if not hmac.compare_digest(sig.encode(), expected.encode()):
        return None
    return user_id
