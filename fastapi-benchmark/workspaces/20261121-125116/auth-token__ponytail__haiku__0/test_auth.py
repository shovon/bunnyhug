import unittest
from auth import make_token, verify_token


class VerifyTokenTest(unittest.TestCase):
    def test_round_trip(self):
        self.assertEqual(verify_token(make_token(42, 's3cret'), 's3cret'), '42')

    def test_wrong_secret(self):
        self.assertIsNone(verify_token(make_token(42, 's3cret'), 'other'))

    def test_tampered_user_id(self):
        sig = make_token(42, 's3cret').split('.', 1)[1]
        self.assertIsNone(verify_token(f'43.{sig}', 's3cret'))

    def test_tampered_signature(self):
        token = make_token(42, 's3cret')
        self.assertIsNone(verify_token(token[:-1] + ('0' if token[-1] != '0' else '1'), 's3cret'))

    def test_malformed(self):
        for bad in ['', 'nodot', '42.', '.', None, 123, 'a.b.c']:
            self.assertIsNone(verify_token(bad, 's3cret'))


if __name__ == '__main__':
    unittest.main()
