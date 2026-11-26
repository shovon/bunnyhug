import unittest
from unittest import mock

from limiter import RateLimiter


class RateLimiterTest(unittest.TestCase):
    def test_allows_up_to_max_calls_then_denies(self):
        rl = RateLimiter(max_calls=2, period=10)
        with mock.patch("limiter.time.monotonic", return_value=0):
            self.assertTrue(rl.allow("a"))
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))

    def test_keys_are_independent(self):
        rl = RateLimiter(max_calls=1, period=10)
        with mock.patch("limiter.time.monotonic", return_value=0):
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))
            self.assertTrue(rl.allow("b"))

    def test_window_slides_and_denied_calls_are_not_recorded(self):
        rl = RateLimiter(max_calls=2, period=10)
        with mock.patch("limiter.time.monotonic") as clock:
            clock.return_value = 0
            self.assertTrue(rl.allow("a"))
            clock.return_value = 5
            self.assertTrue(rl.allow("a"))
            clock.return_value = 6
            self.assertFalse(rl.allow("a"))  # denied at t=6, must not extend the window
            clock.return_value = 10
            self.assertTrue(rl.allow("a"))   # t=0 call expired
            clock.return_value = 14
            self.assertFalse(rl.allow("a"))  # t=5 call still in window
            clock.return_value = 15
            self.assertTrue(rl.allow("a"))   # t=5 call expired


if __name__ == "__main__":
    unittest.main()
