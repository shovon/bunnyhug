from auth import make_token, verify_token


def test_verify_token():
    t = make_token(42, 's3cret')
    assert verify_token(t, 's3cret') == '42'
    assert verify_token(t, 'other') is None
    assert verify_token('43' + t[2:], 's3cret') is None  # tampered user_id
    assert verify_token(t[:-1] + ('0' if t[-1] != '0' else '1'), 's3cret') is None
    for bad in ['', '.', '42', '42.', '.abc', 'a.b.c', '42.é', None, 42, b'42.x']:
        assert verify_token(bad, 's3cret') is None
    assert verify_token(make_token('a.b', 'k'), 'k') == 'a.b'  # dotted user_id
