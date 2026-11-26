import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    # rsplit: the hex signature never contains '.', but a user_id might
    user_id, dot, sig = token.rpartition('.')
    if not dot or not user_id:
        return None
    expected = make_token(user_id, secret).rpartition('.')[2]
    # compare as bytes: compare_digest raises on non-ASCII str
    if hmac.compare_digest(sig.encode(), expected.encode()):
        return user_id
    return None
