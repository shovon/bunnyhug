from auth import make_token, verify_token


def test_round_trip_returns_user_id():
    token = make_token(42, 'secret')
    assert verify_token(token, 'secret') == '42'


def test_wrong_secret_rejected():
    token = make_token(42, 'secret')
    assert verify_token(token, 'other') is None


def test_tampered_user_id_rejected():
    token = make_token(42, 'secret')
    _, sig = token.split('.', 1)
    assert verify_token(f'43.{sig}', 'secret') is None


def test_tampered_signature_rejected():
    token = make_token(42, 'secret')
    uid, sig = token.split('.', 1)
    flipped = ('0' if sig[0] != '0' else '1') + sig[1:]
    assert verify_token(f'{uid}.{flipped}', 'secret') is None


def test_forged_signature_rejected():
    assert verify_token('42.deadbeef', 'secret') is None


def test_missing_separator_rejected():
    token = make_token(42, 'secret')
    sig = token.split('.', 1)[1]
    assert verify_token(sig, 'secret') is None
    assert verify_token('42', 'secret') is None


def test_empty_and_garbage_input_rejected():
    assert verify_token('', 'secret') is None
    assert verify_token('.', 'secret') is None
    assert verify_token('.' + make_token(1, 'secret').split('.', 1)[1], 'secret') is None
    assert verify_token('☃.☃', 'secret') is None


def test_non_string_input_rejected():
    assert verify_token(None, 'secret') is None
    assert verify_token(b'42.abc', 'secret') is None


def test_user_id_containing_dot_round_trips():
    token = make_token('a.b', 'secret')
    assert verify_token(token, 'secret') == 'a.b'
