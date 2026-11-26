import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    user_id, sep, _ = token.rpartition('.')  # signature is hex, so it has no dots
    if not sep or not user_id:
        return None
    expected = make_token(user_id, secret)
    if hmac.compare_digest(token.encode(), expected.encode()):
        return user_id
    return None
