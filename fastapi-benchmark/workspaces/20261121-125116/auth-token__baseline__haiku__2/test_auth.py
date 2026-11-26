import unittest

from auth import make_token, verify_token

SECRET = 'test-secret'


class VerifyTokenTests(unittest.TestCase):
    def test_roundtrip(self):
        token = make_token('alice', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'alice')

    def test_user_id_with_dots(self):
        token = make_token('org.team.alice', SECRET)
        self.assertEqual(verify_token(token, SECRET), 'org.team.alice')

    def test_wrong_secret(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token, 'other-secret'))

    def test_tampered_user_id(self):
        sig = make_token('alice', SECRET).split('.', 1)[1]
        self.assertIsNone(verify_token(f'bob.{sig}', SECRET))

    def test_tampered_signature(self):
        token = make_token('alice', SECRET)
        user_id, sig = token.rsplit('.', 1)
        flipped = ('0' if sig[0] != '0' else '1') + sig[1:]
        self.assertIsNone(verify_token(f'{user_id}.{flipped}', SECRET))

    def test_truncated_signature(self):
        token = make_token('alice', SECRET)
        self.assertIsNone(verify_token(token[:-1], SECRET))

    def test_forged_empty_signature(self):
        self.assertIsNone(verify_token('alice.', SECRET))

    def test_no_separator(self):
        self.assertIsNone(verify_token('alice', SECRET))

    def test_empty_user_id(self):
        sig = make_token('', SECRET).split('.', 1)[1]
        self.assertIsNone(verify_token(f'.{sig}', SECRET))

    def test_non_string_token(self):
        self.assertIsNone(verify_token(None, SECRET))
        self.assertIsNone(verify_token(b'alice.sig', SECRET))

    def test_non_ascii_does_not_raise(self):
        self.assertIsNone(verify_token('alicé.éé', SECRET))


if __name__ == '__main__':
    unittest.main()
