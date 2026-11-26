import unittest

from auth import make_token, verify_token

SECRET = 'test-secret'


class VerifyTokenTests(unittest.TestCase):
    def test_round_trip(self):
        token = make_token('alice', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'alice')

    def test_round_trip_numeric_user_id(self):
        token = make_token(42, SECRET)
        self.assertEqual(verify_token(token, SECRET), '42')

    def test_user_id_containing_dot(self):
        token = make_token('a.b', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'a.b')

    def test_wrong_secret(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token, 'other-secret'))

    def test_tampered_user_id(self):
        _, sig = make_token('alice', SECRET).rsplit('.', 1)
        self.assertIsNone(verify_token(f'bob.{sig}', SECRET))

    def test_tampered_signature(self):
        user_id, sig = make_token('alice', SECRET).rsplit('.', 1)
        flipped = ('0' if sig[0] != '0' else '1') + sig[1:]
        self.assertIsNone(verify_token(f'{user_id}.{flipped}', SECRET))

    def test_truncated_signature(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token[:-1], SECRET))

    def test_forged_token_without_secret(self):
        self.assertIsNone(verify_token('alice.' + 'a' * 64, SECRET))

    def test_malformed_inputs(self):
        for token in ['', 'alice', '.', '.sig', 'alice.', None, 123, b'alice.x', 'alié.ü']:
            with self.subTest(token=token):
                self.assertIsNone(verify_token(token, SECRET))


if __name__ == '__main__':
    unittest.main()
