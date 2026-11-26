import unittest
from unittest import mock

from limiter import RateLimiter


class RateLimiterTest(unittest.TestCase):
    def test_allows_up_to_max_calls_then_rejects(self):
        rl = RateLimiter(3, 10)
        with mock.patch("limiter.time.monotonic", return_value=100.0):
            self.assertEqual([rl.allow("a") for _ in range(5)],
                             [True, True, True, False, False])

    def test_keys_are_independent(self):
        rl = RateLimiter(1, 10)
        with mock.patch("limiter.time.monotonic", return_value=100.0):
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))
            self.assertTrue(rl.allow("b"))

    def test_window_slides(self):
        rl = RateLimiter(2, 10)
        with mock.patch("limiter.time.monotonic") as clock:
            clock.return_value = 0.0
            self.assertTrue(rl.allow("a"))
            clock.return_value = 5.0
            self.assertTrue(rl.allow("a"))
            clock.return_value = 9.0
            self.assertFalse(rl.allow("a"))
            # first call (t=0) ages out at t=10; second (t=5) still counts
            clock.return_value = 10.0
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))
            # t=5 call ages out at t=15
            clock.return_value = 15.0
            self.assertTrue(rl.allow("a"))
            self.assertFalse(rl.allow("a"))

    def test_rejected_calls_are_not_recorded(self):
        rl = RateLimiter(1, 10)
        with mock.patch("limiter.time.monotonic") as clock:
            clock.return_value = 0.0
            self.assertTrue(rl.allow("a"))
            clock.return_value = 5.0
            self.assertFalse(rl.allow("a"))
            # the rejected call at t=5 must not extend the block
            clock.return_value = 10.0
            self.assertTrue(rl.allow("a"))

    def test_zero_max_calls_always_rejects(self):
        rl = RateLimiter(0, 10)
        with mock.patch("limiter.time.monotonic", return_value=0.0):
            self.assertFalse(rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
