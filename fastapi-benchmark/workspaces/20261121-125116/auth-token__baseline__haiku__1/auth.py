import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    # Tokens come from untrusted clients: reject anything that isn't a string
    # before touching it.
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # The signature is hex and never contains '.', so split from the right in
    # case the user_id itself contains a dot.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    try:
        expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
        # Constant-time comparison to avoid leaking the signature via timing.
        if hmac.compare_digest(sig.encode(), expected.encode()):
            return user_id
    except UnicodeEncodeError:
        # Lone surrogates in the token can't be encoded to bytes; they can't be
        # valid tokens produced by make_token either.
        return None
    return None
