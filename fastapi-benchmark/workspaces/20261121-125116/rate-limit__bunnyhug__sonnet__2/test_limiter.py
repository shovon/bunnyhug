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

    def test_window_expires(self):
        self.rl.allow("a")
        self.rl.allow("a")
        self.clock.t = 10
        self.assertTrue(self.rl.allow("a"))

    def test_rejected_calls_not_counted(self):
        self.rl.allow("a")
        self.rl.allow("a")
        self.clock.t = 5
        self.assertFalse(self.rl.allow("a"))
        self.clock.t = 10
        self.assertTrue(self.rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
