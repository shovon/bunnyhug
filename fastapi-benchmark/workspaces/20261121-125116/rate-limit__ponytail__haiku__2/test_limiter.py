import unittest
from unittest import mock

from limiter import RateLimiter


class RateLimiterTest(unittest.TestCase):
    def test_denies_after_max_calls_in_period(self):
        rl = RateLimiter(2, 1.0)
        with mock.patch("limiter.time.monotonic", return_value=0.0):
            self.assertTrue(rl.allow("a"))
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))

    def test_window_slides(self):
        rl = RateLimiter(1, 1.0)
        with mock.patch("limiter.time.monotonic") as clock:
            clock.return_value = 0.0
            self.assertTrue(rl.allow("a"))
            clock.return_value = 0.5
            self.assertFalse(rl.allow("a"))  # denied call must not extend the window
            clock.return_value = 1.0
            self.assertTrue(rl.allow("a"))

    def test_keys_are_independent(self):
        rl = RateLimiter(1, 10.0)
        with mock.patch("limiter.time.monotonic", return_value=0.0):
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))
            self.assertTrue(rl.allow("b"))

    def test_zero_max_calls_always_denies(self):
        rl = RateLimiter(0, 1.0)
        with mock.patch("limiter.time.monotonic", return_value=0.0):
            self.assertFalse(rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
