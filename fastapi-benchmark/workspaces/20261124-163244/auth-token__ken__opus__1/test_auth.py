from auth import make_token, verify_token

S = 'secret'

def test_roundtrip():
    assert verify_token(make_token(42, S), S) == '42'
    assert verify_token(make_token('a.b', S), S) == 'a.b'

def test_rejects():
    good = make_token('alice', S)
    uid, sig = good.rsplit('.', 1)
    assert verify_token(good, 'other') is None              # wrong secret
    assert verify_token(f'bob.{sig}', S) is None             # swapped user
    assert verify_token(f'{uid}.{sig[:-1]}', S) is None      # truncated sig
    assert verify_token(f'{uid}.{sig.upper()}', S) is None   # case-mangled
    assert verify_token(f'{uid}.{sig}é', S) is None          # non-ASCII
    for bad in ['', '.', 'alice', 'alice.', f'.{sig}', None, 123, b'x.y']:
        assert verify_token(bad, S) is None
