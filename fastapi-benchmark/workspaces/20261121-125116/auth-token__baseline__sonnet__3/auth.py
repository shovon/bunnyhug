import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # The signature is hex (no dots), so split on the last dot in case
    # the user_id itself contains dots.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    try:
        expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
        sig_bytes = sig.encode()
    except UnicodeEncodeError:  # e.g. lone surrogates in a forged token
        return None
    # Compare as bytes: constant-time, and safe for non-ASCII input.
    if hmac.compare_digest(sig_bytes, expected.encode()):
        return user_id
    return None
