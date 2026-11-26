import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self, now=0.0):
        self.now = now

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class RateLimiterAllowTest(unittest.TestCase):
    def make(self, max_calls=3, period=10.0):
        clock = FakeClock()
        return RateLimiter(max_calls, period, clock=clock), clock

    def test_allows_up_to_max_calls_then_rejects(self):
        limiter, _ = self.make(max_calls=3, period=10.0)
        self.assertEqual([limiter.allow("a") for _ in range(4)],
                         [True, True, True, False])

    def test_rejected_calls_do_not_consume_capacity(self):
        limiter, clock = self.make(max_calls=2, period=10.0)
        self.assertTrue(limiter.allow("a"))
        self.assertTrue(limiter.allow("a"))
        for _ in range(100):
            self.assertFalse(limiter.allow("a"))
        clock.advance(5.0)
        # Still inside the window of the two accepted calls at t=0.
        self.assertFalse(limiter.allow("a"))
        clock.advance(5.0)
        # Both accepted calls have aged out at exactly period seconds.
        self.assertTrue(limiter.allow("a"))
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))

    def test_capacity_returns_gradually_as_window_slides(self):
        limiter, clock = self.make(max_calls=2, period=10.0)
        self.assertTrue(limiter.allow("a"))      # t=0
        clock.advance(4.0)
        self.assertTrue(limiter.allow("a"))      # t=4
        self.assertFalse(limiter.allow("a"))     # t=4, full
        clock.advance(6.0)                        # t=10: t=0 call expires
        self.assertTrue(limiter.allow("a"))      # t=10
        self.assertFalse(limiter.allow("a"))     # t=10, window holds t=4 and t=10
        clock.advance(4.0)                        # t=14: t=4 expires
        self.assertTrue(limiter.allow("a"))

    def test_keys_are_limited_independently(self):
        limiter, _ = self.make(max_calls=1, period=10.0)
        self.assertTrue(limiter.allow("alice"))
        self.assertFalse(limiter.allow("alice"))
        self.assertTrue(limiter.allow("bob"))
        self.assertFalse(limiter.allow("bob"))

    def test_unseen_key_is_allowed(self):
        limiter, _ = self.make(max_calls=1, period=10.0)
        self.assertTrue(limiter.allow("new-key"))

    def test_zero_elapsed_time_still_counts(self):
        limiter, _ = self.make(max_calls=2, period=1.0)
        self.assertTrue(limiter.allow("a"))
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))

    def test_default_clock_is_monotonic_and_usable(self):
        limiter = RateLimiter(2, 60.0)
        self.assertTrue(limiter.allow("a"))
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))

    def test_rejects_invalid_configuration(self):
        with self.assertRaises(ValueError):
            RateLimiter(0, 1.0)
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)
        with self.assertRaises(ValueError):
            RateLimiter(1, -1.0)


if __name__ == "__main__":
    unittest.main()
