from auth import make_token, verify_token

SECRET = 'test-secret'


def test_round_trip():
    assert verify_token(make_token('42', SECRET), SECRET) == '42'


def test_round_trip_dotted_user_id():
    assert verify_token(make_token('a.b', SECRET), SECRET) == 'a.b'


def test_wrong_secret():
    assert verify_token(make_token('42', SECRET), 'other') is None


def test_tampered_user_id():
    sig = make_token('42', SECRET).split('.', 1)[1]
    assert verify_token(f'7.{sig}', SECRET) is None


def test_malformed():
    for bad in ['', 'nodot', '42.', '.abc', 'x.y.z', None, 42, b'42.abc']:
        assert verify_token(bad, SECRET) is None
