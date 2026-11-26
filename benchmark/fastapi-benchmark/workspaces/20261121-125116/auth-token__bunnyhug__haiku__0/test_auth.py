import unittest

from auth import make_token, verify_token

SECRET = 'correct-secret'


class VerifyTokenTests(unittest.TestCase):
    def test_round_trip_returns_user_id(self):
        token = make_token('alice', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'alice')

    def test_round_trip_user_id_with_dots(self):
        token = make_token('a.b.c', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'a.b.c')

    def test_wrong_secret_rejected(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token, 'other-secret'))

    def test_tampered_user_id_rejected(self):
        token = make_token('alice', SECRET)
        _, sig = token.rsplit('.', 1)
        self.assertIsNone(verify_token(f'mallory.{sig}', SECRET))

    def test_tampered_signature_rejected(self):
        token = make_token('alice', SECRET)
        uid, sig = token.rsplit('.', 1)
        flipped = ('0' if sig[0] != '0' else '1') + sig[1:]
        self.assertIsNone(verify_token(f'{uid}.{flipped}', SECRET))

    def test_truncated_signature_rejected(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token[:-1], SECRET))

    def test_extended_signature_rejected(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token + '0', SECRET))

    def test_missing_separator_rejected(self):
        self.assertIsNone(verify_token('alice', SECRET))

    def test_empty_user_id_rejected(self):
        token = make_token('', SECRET)
        self.assertIsNone(verify_token(token, SECRET))

    def test_empty_token_rejected(self):
        self.assertIsNone(verify_token('', SECRET))

    def test_non_ascii_token_returns_none_not_raises(self):
        self.assertIsNone(verify_token('alice.éé', SECRET))

    def test_non_string_token_rejected(self):
        self.assertIsNone(verify_token(None, SECRET))
        self.assertIsNone(verify_token(b'alice.sig', SECRET))


if __name__ == '__main__':
    unittest.main()
