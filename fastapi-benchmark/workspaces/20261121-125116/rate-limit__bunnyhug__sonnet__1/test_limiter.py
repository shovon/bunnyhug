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

    def make(self, n, period):
        return RateLimiter(n, period, clock=self.clock)

    def test_blocks_after_limit(self):
        rl = self.make(3, 10)
        self.assertEqual([rl.allow("a") for _ in range(5)], [True] * 3 + [False] * 2)

    def test_keys_independent(self):
        rl = self.make(1, 10)
        self.assertTrue(rl.allow("a"))
        self.assertTrue(rl.allow("b"))
        self.assertFalse(rl.allow("a"))

    def test_window_slides(self):
        rl = self.make(2, 10)
        self.assertTrue(rl.allow("a"))  # t=0
        self.clock.t = 5
        self.assertTrue(rl.allow("a"))  # t=5
        self.clock.t = 9.9
        self.assertFalse(rl.allow("a"))
        self.clock.t = 10  # first call expired
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))

    def test_rejected_calls_do_not_extend_lockout(self):
        rl = self.make(1, 10)
        self.assertTrue(rl.allow("a"))
        for t in (1, 5, 9):
            self.clock.t = t
            self.assertFalse(rl.allow("a"))
        self.clock.t = 10
        self.assertTrue(rl.allow("a"))

    def test_idle_keys_are_swept(self):
        rl = self.make(1, 10)
        for i in range(100):
            rl.allow(i)
        self.clock.t = 25
        rl.allow("x")
        self.clock.t = 40
        rl.allow("y")
        self.assertLessEqual(len(rl._calls), 2)

    def test_zero_max_calls_denies_all(self):
        rl = self.make(0, 10)
        self.assertFalse(rl.allow("a"))
        self.assertEqual(rl._calls, {})


if __name__ == "__main__":
    unittest.main()
