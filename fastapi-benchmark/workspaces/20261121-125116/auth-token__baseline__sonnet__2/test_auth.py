from auth import make_token, verify_token


def test_roundtrip():
    assert verify_token(make_token('alice', 's3'), 's3') == 'alice'


def test_dotted_user_id():
    assert verify_token(make_token('a.b', 's3'), 's3') == 'a.b'


def test_wrong_secret():
    assert verify_token(make_token('alice', 's3'), 'other') is None


def test_tampered_user():
    sig = make_token('alice', 's3').split('.')[1]
    assert verify_token('bob.' + sig, 's3') is None


def test_tampered_sig():
    t = make_token('alice', 's3')
    assert verify_token(t[:-1] + ('0' if t[-1] != '0' else '1'), 's3') is None


def test_malformed():
    for t in ['', 'alice', '.', 'alice.', '.abc', 'alice.é', None, 123, b'a.b']:
        assert verify_token(t, 's3') is None
