import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # Signature is hex (no dots), so split on the last dot; user_id may contain dots.
    user_id, sep, _ = token.rpartition('.')
    if not sep or not user_id:
        return None
    try:
        expected = make_token(user_id, secret)
        # Constant-time comparison on bytes (compare_digest rejects non-ASCII str).
        ok = hmac.compare_digest(token.encode(), expected.encode())
    except UnicodeEncodeError:  # e.g. lone surrogates in a forged token
        return None
    return user_id if ok else None
