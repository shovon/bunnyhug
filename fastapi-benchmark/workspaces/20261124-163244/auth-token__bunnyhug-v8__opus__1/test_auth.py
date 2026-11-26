from auth import make_token, verify_token


def test_round_trip_and_rejects_tampering():
    token = make_token('a.b', 's3cret')
    assert verify_token(token, 's3cret') == 'a.b'
    assert verify_token(token, 'other') is None
    assert verify_token('admin' + token[3:], 's3cret') is None
    for bad in ['', '.', 'nodot', token + 'x', None, b'bytes']:
        assert verify_token(bad, 's3cret') is None
