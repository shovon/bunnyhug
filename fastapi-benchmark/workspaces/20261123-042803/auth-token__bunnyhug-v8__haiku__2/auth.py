import hmac, hashlib
def _sign(user_id, secret):
    """The one place the signature rule lives: HMAC-SHA256 of str(user_id), hex-encoded."""
    # surrogatepass: untrusted input may hold lone surrogates; encode must not raise.
    msg = str(user_id).encode('utf-8', 'surrogatepass')
    return hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    return f'{user_id}.{_sign(user_id, secret)}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    # Signatures are hex and contain no '.', so the last '.' separates user_id from signature.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    expected = _sign(user_id, secret)
    # Constant-time compare; both sides as bytes so non-ASCII input can't raise TypeError.
    if not hmac.compare_digest(sig.encode('utf-8', 'surrogatepass'), expected.encode()):
        return None
    return user_id
