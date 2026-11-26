import unittest

from auth import make_token, verify_token

SECRET = 'server-secret'


class VerifyTokenTests(unittest.TestCase):
    def test_round_trip_returns_user_id(self):
        self.assertEqual(verify_token(make_token('42', SECRET), SECRET), '42')

    def test_round_trip_with_dot_in_user_id(self):
        self.assertEqual(verify_token(make_token('a.b', SECRET), SECRET), 'a.b')

    def test_wrong_secret_returns_none(self):
        self.assertIsNone(verify_token(make_token('42', SECRET), 'other'))

    def test_tampered_user_id_returns_none(self):
        sig = make_token('42', SECRET).split('.', 1)[1]
        self.assertIsNone(verify_token('43.' + sig, SECRET))

    def test_tampered_signature_returns_none(self):
        token = make_token('42', SECRET)
        user_id, sig = token.split('.', 1)
        flipped = ('0' if sig[0] != '0' else '1') + sig[1:]
        self.assertIsNone(verify_token(f'{user_id}.{flipped}', SECRET))

    def test_truncated_signature_returns_none(self):
        token = make_token('42', SECRET)
        self.assertIsNone(verify_token(token[:-1], SECRET))

    def test_missing_separator_returns_none(self):
        self.assertIsNone(verify_token('42', SECRET))

    def test_empty_user_id_returns_none(self):
        sig = make_token('', SECRET).split('.', 1)[1]
        self.assertIsNone(verify_token('.' + sig, SECRET))

    def test_empty_token_returns_none(self):
        self.assertIsNone(verify_token('', SECRET))

    def test_non_string_token_returns_none(self):
        self.assertIsNone(verify_token(None, SECRET))
        self.assertIsNone(verify_token(b'42.abc', SECRET))

    def test_non_ascii_signature_returns_none(self):
        self.assertIsNone(verify_token('42.sígnature', SECRET))

    def test_lone_surrogate_returns_none(self):
        self.assertIsNone(verify_token('4\ud800.abc', SECRET))

    def test_forged_signature_returns_none(self):
        self.assertIsNone(verify_token('42.' + 'a' * 64, SECRET))


if __name__ == '__main__':
    unittest.main()
