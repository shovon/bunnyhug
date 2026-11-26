import unittest

from auth import make_token, verify_token

SECRET = 'test-secret'


class VerifyTokenTests(unittest.TestCase):
    def test_round_trip_returns_user_id(self):
        self.assertEqual(verify_token(make_token('alice', SECRET), SECRET), 'alice')

    def test_round_trip_user_id_with_dots(self):
        self.assertEqual(verify_token(make_token('a.b.c', SECRET), SECRET), 'a.b.c')

    def test_integer_user_id_comes_back_as_string(self):
        self.assertEqual(verify_token(make_token(42, SECRET), SECRET), '42')

    def test_wrong_secret_rejected(self):
        self.assertIsNone(verify_token(make_token('alice', SECRET), 'other'))

    def test_tampered_user_id_rejected(self):
        sig = make_token('alice', SECRET).split('.')[-1]
        self.assertIsNone(verify_token(f'mallory.{sig}', SECRET))

    def test_tampered_signature_rejected(self):
        token = make_token('alice', SECRET)
        user_id, sig = token.rsplit('.', 1)
        flipped = ('0' if sig[0] != '0' else '1') + sig[1:]
        self.assertIsNone(verify_token(f'{user_id}.{flipped}', SECRET))

    def test_truncated_signature_rejected(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token[:-1], SECRET))

    def test_empty_signature_rejected(self):
        self.assertIsNone(verify_token('alice.', SECRET))

    def test_no_separator_rejected(self):
        self.assertIsNone(verify_token('alice', SECRET))

    def test_empty_string_rejected(self):
        self.assertIsNone(verify_token('', SECRET))

    def test_non_ascii_signature_rejected(self):
        self.assertIsNone(verify_token('alice.sígnature', SECRET))

    def test_lone_surrogate_rejected(self):
        self.assertIsNone(verify_token('alice.\ud800', SECRET))

    def test_non_string_token_rejected(self):
        self.assertIsNone(verify_token(None, SECRET))
        self.assertIsNone(verify_token(b'alice.sig', SECRET))


if __name__ == '__main__':
    unittest.main()
