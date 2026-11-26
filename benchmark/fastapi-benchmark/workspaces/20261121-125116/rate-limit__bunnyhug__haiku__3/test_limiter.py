import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self, start=0.0):
        self.now = start

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class RateLimiterTest(unittest.TestCase):
    def make(self, max_calls=3, period=10.0):
        clock = FakeClock()
        return RateLimiter(max_calls, period, clock=clock), clock

    def test_allows_up_to_max_calls_then_denies(self):
        limiter, _ = self.make(max_calls=3, period=10)
        self.assertEqual([limiter.allow("a") for _ in range(5)],
                         [True, True, True, False, False])

    def test_keys_are_independent(self):
        limiter, _ = self.make(max_calls=1, period=10)
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))
        self.assertTrue(limiter.allow("b"))

    def test_window_slides_and_capacity_returns_gradually(self):
        limiter, clock = self.make(max_calls=2, period=10)
        self.assertTrue(limiter.allow("k"))   # t=0
        clock.advance(4)
        self.assertTrue(limiter.allow("k"))   # t=4
        self.assertFalse(limiter.allow("k"))  # t=4, window full
        clock.advance(6)                      # t=10: the t=0 hit has expired
        self.assertTrue(limiter.allow("k"))
        self.assertFalse(limiter.allow("k"))  # t=10, t=4 and t=10 fill window
        clock.advance(5)                      # t=15: t=4 expired, t=10 still counts
        self.assertTrue(limiter.allow("k"))
        self.assertFalse(limiter.allow("k"))

    def test_denied_calls_do_not_extend_lockout(self):
        limiter, clock = self.make(max_calls=1, period=10)
        self.assertTrue(limiter.allow("k"))  # t=0
        for _ in range(10):  # hammer every 0.5s from t=0.5 to t=5
            clock.advance(0.5)
            self.assertFalse(limiter.allow("k"))
        clock.advance(5)  # t=10: the t=0 hit expires regardless of the denials
        self.assertTrue(limiter.allow("k"))

    def test_hit_exactly_period_old_is_expired(self):
        limiter, clock = self.make(max_calls=1, period=10)
        self.assertTrue(limiter.allow("k"))  # t=0
        clock.advance(9.5)
        self.assertFalse(limiter.allow("k"))  # t=9.5
        clock.advance(0.5)
        self.assertTrue(limiter.allow("k"))   # t=10

    def test_stale_keys_are_swept(self):
        limiter, clock = self.make(max_calls=1, period=1)
        for i in range(RateLimiter._SWEEP_EVERY - 1):
            limiter.allow(f"k{i}")
        clock.advance(2)
        limiter.allow("fresh")  # triggers the sweep on this call
        self.assertEqual(set(limiter._hits), {"fresh"})

    def test_rejects_invalid_configuration(self):
        with self.assertRaises(ValueError):
            RateLimiter(0, 1)
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)


if __name__ == "__main__":
    unittest.main()
