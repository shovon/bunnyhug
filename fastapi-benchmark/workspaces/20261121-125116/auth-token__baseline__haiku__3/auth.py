import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None.

    Untrusted input: any malformed or forged token yields None rather than raising.
    The signature is checked by recomputing the full token with make_token and
    comparing in constant time, so the signature is never parsed or trusted.
    """
    if not isinstance(token, str):
        return None
    # The signature is hex and never contains '.', so the last '.' separates it.
    user_id, sep, _sig = token.rpartition('.')
    if not sep:
        return None
    try:
        expected = make_token(user_id, secret).encode()
        provided = token.encode()
    except (UnicodeEncodeError, AttributeError):
        return None
    if hmac.compare_digest(expected, provided):
        return user_id
    return None
