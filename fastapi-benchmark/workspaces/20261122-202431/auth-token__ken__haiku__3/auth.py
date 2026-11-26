import hmac, hashlib
def make_token(user_id, secret):
    """Create a signed token of the form 'user_id.signature'."""
    sig = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    return f'{user_id}.{sig}'
def verify_token(token, secret):
    """Return the user_id if the token signature is valid, else None."""
    if not isinstance(token, str):
        return None
    try:
        token.encode()  # lone surrogates from untrusted JSON would crash make_token
    except UnicodeEncodeError:
        return None
    user_id, sep, sig = token.rpartition('.')  # signature is hex, so last '.' splits
    if not sep:
        return None
    expected = make_token(user_id, secret).rpartition('.')[2]
    if not hmac.compare_digest(sig.encode(), expected.encode()):  # constant-time
        return None
    return user_id
