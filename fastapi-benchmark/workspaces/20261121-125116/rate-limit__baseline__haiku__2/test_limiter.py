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

    def test_allows_up_to_max_calls_then_denies(self):
        rl = RateLimiter(3, 10, clock=self.clock)
        self.assertEqual([rl.allow("a") for _ in range(5)],
                         [True, True, True, False, False])

    def test_allows_again_after_period_elapses(self):
        rl = RateLimiter(2, 10, clock=self.clock)
        self.assertTrue(rl.allow("a"))
        self.clock.advance(4)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.clock.advance(6)  # first call (t=0) is now exactly `period` old
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))

    def test_sliding_window_not_fixed_window(self):
        rl = RateLimiter(2, 10, clock=self.clock)
        self.assertTrue(rl.allow("a"))   # t=0
        self.clock.advance(9)
        self.assertTrue(rl.allow("a"))   # t=9
        self.clock.advance(2)            # t=11: only the t=9 call is in window
        self.assertTrue(rl.allow("a"))   # t=11
        self.assertFalse(rl.allow("a"))  # t=11: t=9 and t=11 both in window

    def test_keys_are_independent(self):
        rl = RateLimiter(1, 10, clock=self.clock)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.assertTrue(rl.allow("b"))

    def test_denied_calls_do_not_extend_lockout(self):
        rl = RateLimiter(1, 10, clock=self.clock)
        self.assertTrue(rl.allow("a"))
        for _ in range(100):
            self.clock.advance(0.05)
            self.assertFalse(rl.allow("a"))
        self.clock.advance(10 - 5 + 0.01)  # 10s after the only allowed call
        self.assertTrue(rl.allow("a"))

    def test_zero_max_calls_denies_everything(self):
        rl = RateLimiter(0, 10, clock=self.clock)
        self.assertFalse(rl.allow("a"))

    def test_default_clock_is_monotonic(self):
        rl = RateLimiter(1, 60)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
