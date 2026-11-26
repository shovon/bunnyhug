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
    def setUp(self):
        self.clock = FakeClock()
        self.limiter = RateLimiter(max_calls=3, period=10, clock=self.clock)

    def test_allows_up_to_max_calls_then_denies(self):
        self.assertEqual([self.limiter.allow("a") for _ in range(4)],
                         [True, True, True, False])

    def test_denied_calls_stay_denied_within_period(self):
        for _ in range(3):
            self.limiter.allow("a")
        self.clock.advance(9.9)
        self.assertFalse(self.limiter.allow("a"))

    def test_allows_again_after_period_passes(self):
        for _ in range(3):
            self.limiter.allow("a")
        self.clock.advance(10)
        self.assertTrue(self.limiter.allow("a"))

    def test_window_slides_one_call_at_a_time(self):
        self.clock.now = 0
        self.assertTrue(self.limiter.allow("a"))  # t=0
        self.clock.now = 4
        self.assertTrue(self.limiter.allow("a"))  # t=4
        self.clock.now = 6
        self.assertTrue(self.limiter.allow("a"))  # t=6
        self.clock.now = 9
        self.assertFalse(self.limiter.allow("a"))  # t=0 still in window
        self.clock.now = 10
        self.assertTrue(self.limiter.allow("a"))  # t=0 expired, t=4 and t=6 remain
        self.assertFalse(self.limiter.allow("a"))

    def test_keys_are_independent(self):
        for _ in range(3):
            self.limiter.allow("a")
        self.assertFalse(self.limiter.allow("a"))
        self.assertTrue(self.limiter.allow("b"))

    def test_denied_calls_do_not_extend_block(self):
        for _ in range(3):
            self.limiter.allow("a")
        self.clock.advance(5)
        for _ in range(20):
            self.assertFalse(self.limiter.allow("a"))
        self.clock.advance(5)  # 10s after the allowed calls
        self.assertTrue(self.limiter.allow("a"))

    def test_idle_keys_are_swept(self):
        self.limiter.allow("old")
        self.clock.advance(11)
        self.limiter.allow("new")  # triggers sweep
        self.assertNotIn("old", self.limiter._windows)
        self.assertIn("new", self.limiter._windows)

    def test_invalid_arguments_rejected(self):
        with self.assertRaises(ValueError):
            RateLimiter(max_calls=0, period=1)
        with self.assertRaises(ValueError):
            RateLimiter(max_calls=1, period=0)


if __name__ == "__main__":
    unittest.main()
