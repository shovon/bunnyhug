from auth import make_token, verify_token

def test_round_trip():
    assert verify_token(make_token(42, 's'), 's') == '42'

def test_dotted_user_id():
    assert verify_token(make_token('a.b', 's'), 's') == 'a.b'

def test_wrong_secret():
    assert verify_token(make_token(42, 's'), 'other') is None

def test_tampered_user_id():
    sig = make_token(1, 's').split('.', 1)[1]
    assert verify_token('2.' + sig, 's') is None

def test_tampered_signature():
    tok = make_token(1, 's')
    bad = tok[:-1] + ('0' if tok[-1] != '0' else '1')
    assert verify_token(bad, 's') is None

def test_malformed():
    assert verify_token('no-dot-here', 's') is None
    assert verify_token('', 's') is None
    assert verify_token(None, 's') is None
    assert verify_token(123, 's') is None

def test_non_ascii_and_surrogates_do_not_crash():
    assert verify_token('\ud800.abc', 's') is None
    assert verify_token('1.éé', 's') is None

if __name__ == '__main__':
    for name, fn in list(globals().items()):
        if name.startswith('test_'):
            fn()
    print('ok')
