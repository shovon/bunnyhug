from auth import make_token, verify_token

SECRET = 'k'


def test_round_trip():
    assert verify_token(make_token('alice', SECRET), SECRET) == 'alice'


def test_user_id_with_dots_round_trips():
    assert verify_token(make_token('a.b.c', SECRET), SECRET) == 'a.b.c'


def test_wrong_secret_rejected():
    assert verify_token(make_token('alice', SECRET), 'other') is None


def test_tampered_user_id_rejected():
    sig = make_token('alice', SECRET).split('.', 1)[1]
    assert verify_token(f'bob.{sig}', SECRET) is None


def test_forged_and_malformed_tokens_rejected():
    assert verify_token('alice', SECRET) is None
    assert verify_token('alice.', SECRET) is None
    assert verify_token('alice.' + 'é' * 3, SECRET) is None  # non-ASCII must not raise
    assert verify_token('', SECRET) is None
