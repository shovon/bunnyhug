import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or '.' not in token:
        return None
    user_id, _, sig = token.rpartition('.')  # hex signature has no dots; user_id may
    expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # bytes compare: str compare_digest raises TypeError on non-ASCII attacker input
    return user_id if hmac.compare_digest(expected.encode(), sig.encode()) else None
