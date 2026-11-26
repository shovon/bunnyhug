import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


class RateLimiterTest(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.rl = RateLimiter(max_calls=3, period=10)
        self.rl._now = self.clock

    def test_allows_up_to_max_calls_then_denies(self):
        self.assertEqual([self.rl.allow("a") for _ in range(4)],
                         [True, True, True, False])

    def test_denied_calls_do_not_extend_block(self):
        for _ in range(3):
            self.rl.allow("a")
        self.clock.t = 5
        self.assertFalse(self.rl.allow("a"))
        self.clock.t = 10  # first hit (t=0) leaves the window at t=10
        self.assertTrue(self.rl.allow("a"))

    def test_window_slides_one_call_at_a_time(self):
        self.clock.t = 0
        self.rl.allow("a")
        self.clock.t = 4
        self.rl.allow("a")
        self.rl.allow("a")
        self.clock.t = 9
        self.assertFalse(self.rl.allow("a"))
        self.clock.t = 10  # only the t=0 call has expired
        self.assertTrue(self.rl.allow("a"))
        self.assertFalse(self.rl.allow("a"))

    def test_keys_are_independent(self):
        for _ in range(3):
            self.rl.allow("a")
        self.assertFalse(self.rl.allow("a"))
        self.assertTrue(self.rl.allow("b"))

    def test_zero_max_calls_always_denies(self):
        rl = RateLimiter(max_calls=0, period=10)
        rl._now = self.clock
        self.assertFalse(rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
