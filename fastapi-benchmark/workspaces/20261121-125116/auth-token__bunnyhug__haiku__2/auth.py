import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None.

    Tokens come from untrusted clients, so any malformed input yields None
    rather than an exception.
    """
    if not isinstance(token, str):
        return None
    # The signature is hex and never contains '.', so split on the last dot;
    # this keeps user_ids that themselves contain dots working.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    expected = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # Constant-time comparison on bytes. 'replace' maps any non-ASCII input to
    # bytes that cannot match the ASCII hex digest, so it never yields a false match.
    if not hmac.compare_digest(expected.encode(), sig.encode('utf-8', errors='replace')):
        return None
    return user_id
