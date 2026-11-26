import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # The signature is hex (no dots), so split on the last dot; user_id may contain dots.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    try:
        expected = make_token(user_id, secret).rpartition('.')[2]
        # Compare as bytes: str inputs with non-ASCII chars would raise TypeError.
        if hmac.compare_digest(expected.encode(), sig.encode()):
            return user_id
    except (UnicodeError, TypeError, ValueError):
        pass
    return None
