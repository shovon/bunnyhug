import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self, start=0.0):
        self.now = start

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class RateLimiterTests(unittest.TestCase):
    def make(self, max_calls=3, period=10.0):
        clock = FakeClock()
        return RateLimiter(max_calls, period, clock=clock), clock

    def test_allows_up_to_max_calls_then_denies(self):
        rl, _ = self.make(max_calls=3, period=10.0)
        self.assertEqual([rl.allow("a") for _ in range(4)], [True, True, True, False])

    def test_denied_calls_stay_denied_within_window(self):
        rl, clock = self.make(max_calls=1, period=10.0)
        self.assertTrue(rl.allow("a"))
        clock.advance(5)
        self.assertFalse(rl.allow("a"))
        clock.advance(4.9)
        self.assertFalse(rl.allow("a"))

    def test_denied_calls_do_not_extend_block(self):
        # Denied attempts must not be recorded, or spamming would lock the client out forever.
        rl, clock = self.make(max_calls=1, period=10.0)
        self.assertTrue(rl.allow("a"))
        for _ in range(20):
            clock.advance(0.5)
            self.assertFalse(rl.allow("a"))
        clock.advance(0.5)  # now 10.5s after the allowed call
        self.assertTrue(rl.allow("a"))

    def test_window_slides_one_call_at_a_time(self):
        rl, clock = self.make(max_calls=2, period=10.0)
        self.assertTrue(rl.allow("a"))  # t=0
        clock.advance(4)
        self.assertTrue(rl.allow("a"))  # t=4
        clock.advance(4)
        self.assertFalse(rl.allow("a"))  # t=8, window holds 0 and 4
        clock.advance(2)
        self.assertTrue(rl.allow("a"))  # t=10, the t=0 call has aged out
        self.assertFalse(rl.allow("a"))  # window holds 4 and 10

    def test_boundary_call_exactly_period_old_is_expired(self):
        rl, clock = self.make(max_calls=1, period=10.0)
        self.assertTrue(rl.allow("a"))
        clock.advance(10.0)
        self.assertTrue(rl.allow("a"))

    def test_keys_are_independent(self):
        rl, _ = self.make(max_calls=1, period=10.0)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.assertTrue(rl.allow("b"))

    def test_max_calls_zero_rejected(self):
        with self.assertRaises(ValueError):
            RateLimiter(0, 1.0)

    def test_non_positive_period_rejected(self):
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)
        with self.assertRaises(ValueError):
            RateLimiter(1, -1.0)

    def test_default_clock_is_usable(self):
        rl = RateLimiter(2, 60.0)
        self.assertTrue(rl.allow("a"))
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
