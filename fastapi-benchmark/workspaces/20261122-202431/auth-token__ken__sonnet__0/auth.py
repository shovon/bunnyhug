import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str) or not isinstance(secret, str):
        return None
    # rsplit: the signature is hex and has no '.', so user_id may contain one.
    user_id, dot, sig = token.rpartition('.')
    if not dot or not user_id:
        return None
    want = hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()
    # compare as bytes: compare_digest raises TypeError on non-ASCII str
    if hmac.compare_digest(sig.encode(), want.encode()):
        return user_id
    return None
