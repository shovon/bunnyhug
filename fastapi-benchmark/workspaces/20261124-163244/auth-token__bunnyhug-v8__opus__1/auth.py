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
    # The signature is hex and never contains '.', so split on the last one;
    # this keeps user_ids that themselves contain '.' intact.
    user_id, sep, sig = token.rpartition('.')
    if not sep or not user_id:
        return None
    # Constant-time comparison to avoid leaking the signature via timing.
    if not hmac.compare_digest(sig.encode(), _sign(user_id, secret).encode()):
        return None
    return user_id
