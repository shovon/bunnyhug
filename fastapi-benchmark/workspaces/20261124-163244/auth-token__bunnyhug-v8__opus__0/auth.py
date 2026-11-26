import hmac, hashlib
def _sign(user_id, secret):
    return hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    return f'{user_id}.{_sign(user_id, secret)}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    # rpartition: the hex signature never contains '.', but user_id might.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    # Constant-time compare on bytes (str compare_digest rejects non-ASCII input).
    expected = _sign(user_id, secret).encode()
    if hmac.compare_digest(expected, sig.encode('utf-8', 'surrogatepass')):
        return user_id
    return None
