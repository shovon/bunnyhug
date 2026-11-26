import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


class RateLimiterTest(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()

    def make(self, n, p):
        return RateLimiter(n, p, _clock=self.clock)

    def test_blocks_after_limit(self):
        rl = self.make(3, 10)
        self.assertEqual([rl.allow("a") for _ in range(5)], [True] * 3 + [False] * 2)

    def test_keys_independent(self):
        rl = self.make(1, 10)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.assertTrue(rl.allow("b"))

    def test_recovers_after_period(self):
        rl = self.make(2, 10)
        rl.allow("a")
        rl.allow("a")
        self.assertFalse(rl.allow("a"))
        self.clock.t += 10
        self.assertTrue(rl.allow("a"))

    def test_sliding_window_no_boundary_burst(self):
        rl = self.make(2, 10)
        self.assertTrue(rl.allow("a"))  # t=0
        self.clock.t += 9
        self.assertTrue(rl.allow("a"))  # t=9
        self.clock.t += 2               # t=11: first expired, second not
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))

    def test_rejected_calls_do_not_extend_lockout(self):
        rl = self.make(1, 10)
        self.assertTrue(rl.allow("a"))
        for _ in range(5):
            self.clock.t += 1
            self.assertFalse(rl.allow("a"))
        self.clock.t += 5  # t=10 since the only allowed call
        self.assertTrue(rl.allow("a"))

    def test_zero_max_calls(self):
        rl = self.make(0, 10)
        self.assertFalse(rl.allow("a"))
        self.assertEqual(len(rl._calls), 0)

    def test_stale_keys_swept(self):
        rl = self.make(1, 10)
        for i in range(100):
            rl.allow(i)
        self.clock.t += 25
        rl.allow("x")
        self.assertEqual(set(rl._calls), {"x"})

    def test_invalid_args(self):
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)
        with self.assertRaises(ValueError):
            RateLimiter(-1, 1)


if __name__ == "__main__":
    unittest.main()
