import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None.

    Tokens come from untrusted clients, so every malformed input yields None
    rather than an exception. The signature is compared in constant time.
    """
    if not isinstance(token, str):
        return None
    # The signature is hex and never contains '.', so split on the last dot;
    # user_id itself may contain dots.
    user_id, sep, sig = token.rpartition('.')
    if not sep:
        return None
    try:
        expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
        provided_bytes = sig.encode()
        expected_bytes = expected.encode()
    except UnicodeEncodeError:
        # Lone surrogates cannot be encoded; such a token cannot be valid.
        return None
    if not hmac.compare_digest(provided_bytes, expected_bytes):
        return None
    return user_id
