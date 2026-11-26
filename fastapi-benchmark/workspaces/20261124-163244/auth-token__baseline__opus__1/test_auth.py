from auth import make_token, verify_token

SECRET = 's3cret'


def test_valid_token_roundtrip():
    assert verify_token(make_token('alice', SECRET), SECRET) == 'alice'
    assert verify_token(make_token(42, SECRET), SECRET) == '42'


def test_user_id_containing_dot():
    assert verify_token(make_token('a.b', SECRET), SECRET) == 'a.b'


def test_wrong_secret():
    assert verify_token(make_token('alice', SECRET), 'other') is None


def test_tampered_user_id():
    sig = make_token('alice', SECRET).split('.', 1)[1]
    assert verify_token(f'admin.{sig}', SECRET) is None


def test_tampered_signature():
    token = make_token('alice', SECRET)
    flipped = token[:-1] + ('0' if token[-1] != '0' else '1')
    assert verify_token(flipped, SECRET) is None


def test_malformed_tokens():
    for bad in ['', '.', 'alice', 'alice.', '.abc', 'alice.zzé', None, 123, b'alice.x']:
        assert verify_token(bad, SECRET) is None
