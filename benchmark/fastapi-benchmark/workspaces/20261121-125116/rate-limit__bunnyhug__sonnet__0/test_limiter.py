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
        self.rl = RateLimiter(2, 10, clock=self.clock)

    def test_blocks_after_limit(self):
        self.assertTrue(self.rl.allow("a"))
        self.assertTrue(self.rl.allow("a"))
        self.assertFalse(self.rl.allow("a"))

    def test_keys_independent(self):
        self.rl.allow("a")
        self.rl.allow("a")
        self.assertTrue(self.rl.allow("b"))

    def test_recovers_after_period(self):
        self.rl.allow("a")
        self.rl.allow("a")
        self.clock.t = 9.9
        self.assertFalse(self.rl.allow("a"))
        self.clock.t = 10.0
        self.assertTrue(self.rl.allow("a"))

    def test_rejected_calls_not_counted(self):
        self.rl.allow("a")
        self.rl.allow("a")
        self.clock.t = 5
        for _ in range(100):
            self.assertFalse(self.rl.allow("a"))
        self.clock.t = 10
        self.assertTrue(self.rl.allow("a"))

    def test_zero_max_calls(self):
        self.assertFalse(RateLimiter(0, 10, clock=self.clock).allow("a"))

    def test_idle_keys_swept(self):
        self.rl.allow("a")
        self.clock.t = 25
        self.rl.allow("b")
        self.assertNotIn("a", self.rl._calls)


if __name__ == "__main__":
    unittest.main()
