import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    user_id, sep, sig = token.rpartition('.')  # user_id may itself contain dots; the hex sig never does
    if not sep:
        return None
    expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # constant-time compare so the signature cannot be guessed byte by byte from timing
    return user_id if hmac.compare_digest(expected.encode(), sig.encode()) else None
