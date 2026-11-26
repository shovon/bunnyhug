import unittest
from unittest import mock

from limiter import RateLimiter


class RateLimiterTest(unittest.TestCase):
    def test_limits_per_key_within_window(self):
        rl = RateLimiter(max_calls=2, period=10)
        with mock.patch("limiter.time.monotonic", return_value=100.0):
            self.assertTrue(rl.allow("a"))
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))
            self.assertTrue(rl.allow("b"))  # other keys have their own budget

    def test_window_slides_and_frees_budget(self):
        rl = RateLimiter(max_calls=2, period=10)
        with mock.patch("limiter.time.monotonic") as clock:
            clock.return_value = 0.0
            self.assertTrue(rl.allow("a"))
            clock.return_value = 5.0
            self.assertTrue(rl.allow("a"))
            clock.return_value = 9.0
            self.assertFalse(rl.allow("a"))
            clock.return_value = 10.0  # first call is now exactly period old
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))

    def test_zero_max_calls_always_denies(self):
        rl = RateLimiter(max_calls=0, period=10)
        with mock.patch("limiter.time.monotonic", return_value=0.0):
            self.assertFalse(rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
