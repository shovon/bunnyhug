import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None.

    Tokens come from untrusted clients, so every malformed input yields None
    rather than an exception.
    """
    if not isinstance(token, str):
        return None
    # make_token emits 'user_id.hexdigest'. The hex digest never contains a dot,
    # so splitting on the last dot keeps any dots inside user_id intact.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    try:
        expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
        # compare_digest runs in constant time, so timing reveals nothing about the
        # expected signature. Compare as bytes: str inputs must be ASCII.
        if hmac.compare_digest(expected.encode(), sig.encode()):
            return user_id
    except UnicodeEncodeError:
        # Lone surrogates in the attacker-supplied token cannot be encoded.
        return None
    return None
