from auth import make_token, verify_token

SECRET = 's3cret'


def test_roundtrip():
    assert verify_token(make_token(42, SECRET), SECRET) == '42'


def test_user_id_with_dot():
    assert verify_token(make_token('a.b', SECRET), SECRET) == 'a.b'


def test_wrong_secret():
    assert verify_token(make_token(42, SECRET), 'other') is None


def test_tampered_user_id():
    sig = make_token(42, SECRET).split('.', 1)[1]
    assert verify_token(f'43.{sig}', SECRET) is None


def test_tampered_signature():
    token = make_token(42, SECRET)
    flipped = token[:-1] + ('0' if token[-1] != '0' else '1')
    assert verify_token(flipped, SECRET) is None


def test_malformed():
    for bad in ['', '.', '42', '42.', '.abc', None, 123, b'42.abc', '42.éé']:
        assert verify_token(bad, SECRET) is None
