import unittest

from auth import make_token, verify_token

SECRET = 'test-secret'


class VerifyTokenTests(unittest.TestCase):
    def test_roundtrip_returns_user_id(self):
        self.assertEqual(verify_token(make_token('42', SECRET), SECRET), '42')

    def test_user_id_with_dot_roundtrips(self):
        self.assertEqual(verify_token(make_token('a.b', SECRET), SECRET), 'a.b')

    def test_wrong_secret_rejected(self):
        self.assertIsNone(verify_token(make_token('42', SECRET), 'other'))

    def test_tampered_user_id_rejected(self):
        sig = make_token('42', SECRET).split('.', 1)[1]
        self.assertIsNone(verify_token(f'43.{sig}', SECRET))

    def test_tampered_signature_rejected(self):
        token = make_token('42', SECRET)
        user_id, sig = token.rsplit('.', 1)
        bad = sig[:-1] + ('0' if sig[-1] != '0' else '1')
        self.assertIsNone(verify_token(f'{user_id}.{bad}', SECRET))

    def test_malformed_tokens_rejected(self):
        for token in ['', 'nodot', '.', '42.', '.abc', '42.not-a-real-sig']:
            with self.subTest(token=token):
                self.assertIsNone(verify_token(token, SECRET))

    def test_non_string_rejected(self):
        for token in [None, 42, b'42.abc']:
            with self.subTest(token=token):
                self.assertIsNone(verify_token(token, SECRET))


if __name__ == '__main__':
    unittest.main()
