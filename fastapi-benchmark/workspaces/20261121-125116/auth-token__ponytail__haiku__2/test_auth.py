from auth import make_token, verify_token

SECRET = 'top-secret'


def test_round_trip():
    assert verify_token(make_token('alice', SECRET), SECRET) == 'alice'


def test_user_id_with_dots_round_trips():
    assert verify_token(make_token('a.b.c', SECRET), SECRET) == 'a.b.c'


def test_wrong_secret_rejected():
    assert verify_token(make_token('alice', SECRET), 'other') is None


def test_tampered_user_id_rejected():
    sig = make_token('alice', SECRET).rpartition('.')[2]
    assert verify_token(f'bob.{sig}', SECRET) is None


def test_tampered_signature_rejected():
    tok = make_token('alice', SECRET)
    assert verify_token(tok[:-1] + ('0' if tok[-1] != '0' else '1'), SECRET) is None


def test_malformed_rejected():
    assert verify_token('', SECRET) is None
    assert verify_token('no-dot-here', SECRET) is None
    assert verify_token('alice.', SECRET) is None
    assert verify_token('alice.zzé', SECRET) is None
    assert verify_token(None, SECRET) is None


if __name__ == '__main__':
    for name, fn in list(globals().items()):
        if name.startswith('test_'):
            fn()
    print('ok')
