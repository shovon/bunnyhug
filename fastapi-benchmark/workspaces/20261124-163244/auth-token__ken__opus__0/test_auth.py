from auth import make_token, verify_token

S = 'secret'


def test_roundtrip():
    assert verify_token(make_token('alice', S), S) == 'alice'
    assert verify_token(make_token(42, S), S) == '42'
    assert verify_token(make_token('a.b.c', S), S) == 'a.b.c'


def test_wrong_secret():
    assert verify_token(make_token('alice', S), 'other') is None


def test_tampered():
    t = make_token('alice', S)
    sig = t.split('.', 1)[1]
    assert verify_token('bob.' + sig, S) is None
    assert verify_token(t[:-1] + ('0' if t[-1] != '0' else '1'), S) is None
    assert verify_token(t.upper(), S) is None


def test_malformed():
    for bad in ['', '.', 'alice', 'alice.', '.abc', 'alice.é', None, 123, b'alice.x']:
        assert verify_token(bad, S) is None
