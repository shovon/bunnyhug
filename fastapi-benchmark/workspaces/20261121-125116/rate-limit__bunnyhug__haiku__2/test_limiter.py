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
        limiter, _ = self.make(max_calls=3, period=10.0)
        self.assertEqual([limiter.allow("a") for _ in range(5)],
                         [True, True, True, False, False])

    def test_keys_are_independent(self):
        limiter, _ = self.make(max_calls=1, period=10.0)
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))
        self.assertTrue(limiter.allow("b"))

    def test_window_slides_and_frees_capacity(self):
        limiter, clock = self.make(max_calls=2, period=10.0)
        self.assertTrue(limiter.allow("a"))  # t=0
        clock.advance(4)
        self.assertTrue(limiter.allow("a"))  # t=4
        clock.advance(1)
        self.assertFalse(limiter.allow("a"))  # t=5, both still in window
        clock.advance(5)                      # t=10: t=0 expires exactly
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))  # t=4 still in window

    def test_denied_calls_do_not_extend_lockout(self):
        limiter, clock = self.make(max_calls=1, period=10.0)
        self.assertTrue(limiter.allow("a"))  # t=0
        clock.advance(5)
        self.assertFalse(limiter.allow("a"))  # t=5, denied, not recorded
        clock.advance(5)                      # t=10
        self.assertTrue(limiter.allow("a"))

    def test_window_boundary_is_half_open(self):
        limiter, clock = self.make(max_calls=1, period=10.0)
        limiter.allow("a")
        clock.advance(9.5)                    # t=9.5, t=0 still in window
        self.assertFalse(limiter.allow("a"))
        clock.advance(0.5)                    # t=10.0, exactly at boundary
        self.assertTrue(limiter.allow("a"))

    def test_idle_keys_are_swept(self):
        limiter, clock = self.make(max_calls=1, period=10.0)
        for i in range(100):
            limiter.allow(f"k{i}")
        self.assertEqual(len(limiter._log), 100)
        clock.advance(10)
        limiter.allow("fresh")  # triggers sweep of expired keys
        self.assertEqual(set(limiter._log), {"fresh"})

    def test_rejects_invalid_configuration(self):
        with self.assertRaises(ValueError):
            RateLimiter(0, 1.0)
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)


if __name__ == "__main__":
    unittest.main()
