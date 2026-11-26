import hmac, hashlib
def _sign(user_id, secret):
    """The one place the signature rule lives; used by make_token and verify_token."""
    return hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    return f'{user_id}.{_sign(user_id, secret)}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    # Tokens are untrusted: reject anything that isn't a str of the expected shape.
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # The signature is hex and never contains '.', so split on the last dot
    # (user_id itself may contain dots).
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    expected = _sign(user_id, secret)
    # Compare as bytes: compare_digest raises TypeError on non-ASCII str input.
    if not hmac.compare_digest(expected.encode(), sig.encode()):
        return None
    return user_id
