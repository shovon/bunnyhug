import unittest

from auth import make_token, verify_token

SECRET = 'test-secret'


class VerifyTokenTests(unittest.TestCase):
    def test_valid_token_returns_user_id(self):
        token = make_token('alice', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'alice')

    def test_integer_user_id_round_trips_as_string(self):
        token = make_token(42, SECRET)
        self.assertEqual(verify_token(token, SECRET), '42')

    def test_user_id_containing_dot_is_accepted(self):
        token = make_token('a.b', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'a.b')

    def test_wrong_secret_returns_none(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token, 'other-secret'))

    def test_tampered_user_id_returns_none(self):
        token = make_token('alice', SECRET)
        sig = token.rsplit('.', 1)[1]
        self.assertIsNone(verify_token(f'mallory.{sig}', SECRET))

    def test_tampered_signature_returns_none(self):
        token = make_token('alice', SECRET)
        user_id, sig = token.rsplit('.', 1)
        flipped = ('0' if sig[0] != '0' else '1') + sig[1:]
        self.assertIsNone(verify_token(f'{user_id}.{flipped}', SECRET))

    def test_missing_signature_returns_none(self):
        self.assertIsNone(verify_token('alice', SECRET))
        self.assertIsNone(verify_token('alice.', SECRET))

    def test_empty_token_returns_none(self):
        self.assertIsNone(verify_token('', SECRET))

    def test_non_string_token_returns_none(self):
        self.assertIsNone(verify_token(None, SECRET))
        self.assertIsNone(verify_token(b'alice.sig', SECRET))

    def test_non_ascii_token_returns_none(self):
        self.assertIsNone(verify_token('ålice.' + 'a' * 64, SECRET))

    def test_signature_from_other_user_returns_none(self):
        token = make_token('alice', SECRET)
        other = make_token('bob', SECRET)
        self.assertIsNone(verify_token(f'bob.{token.rsplit(".", 1)[1]}', SECRET))
        self.assertEqual(verify_token(other, SECRET), 'bob')


if __name__ == '__main__':
    unittest.main()
