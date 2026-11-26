import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # Split on the last '.' so user_ids containing '.' still round-trip;
    # the signature itself is hex and never contains '.'.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id or not sig:
        return None
    expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # Constant-time comparison to avoid leaking signature bytes via timing.
    # Compare as bytes: compare_digest raises TypeError on non-ASCII str.
    if not hmac.compare_digest(sig.encode(), expected.encode()):
        return None
    return user_id
