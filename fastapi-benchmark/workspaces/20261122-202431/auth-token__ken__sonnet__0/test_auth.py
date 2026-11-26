from auth import make_token, verify_token

def test_roundtrip():
    assert verify_token(make_token('42', 's'), 's') == '42'
    assert verify_token(make_token('a.b', 's'), 's') == 'a.b'

def test_rejects():
    t = make_token('42', 's')
    uid, sig = t.split('.')
    bad = [
        t, # wrong secret below
    ]
    assert verify_token(t, 'other') is None
    assert verify_token('43.' + sig, 's') is None          # tampered id
    assert verify_token(uid + '.' + sig[:-1] + ('0' if sig[-1] != '0' else '1'), 's') is None
    assert verify_token(uid + '.' + sig.upper(), 's') is None
    assert verify_token(uid, 's') is None                  # no dot
    assert verify_token('.' + sig, 's') is None            # empty id
    assert verify_token(uid + '.', 's') is None            # empty sig
    assert verify_token('', 's') is None
    assert verify_token(uid + '.é', 's') is None      # non-ascii
    assert verify_token(None, 's') is None
    assert verify_token(b'x.y', 's') is None
