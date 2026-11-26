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
        self.rl = RateLimiter(3, 10, clock=self.clock)

    def test_blocks_after_limit(self):
        self.assertEqual([self.rl.allow("a") for _ in range(5)],
                         [True, True, True, False, False])

    def test_keys_independent(self):
        for _ in range(3):
            self.rl.allow("a")
        self.assertFalse(self.rl.allow("a"))
        self.assertTrue(self.rl.allow("b"))

    def test_window_slides(self):
        self.rl.allow("a")
        self.clock.t += 5
        self.rl.allow("a")
        self.rl.allow("a")
        self.assertFalse(self.rl.allow("a"))
        self.clock.t += 5  # first call is now exactly period old
        self.assertTrue(self.rl.allow("a"))
        self.assertFalse(self.rl.allow("a"))

    def test_rejected_calls_not_counted(self):
        for _ in range(3):
            self.rl.allow("a")
        for _ in range(100):
            self.assertFalse(self.rl.allow("a"))
        self.clock.t += 10
        self.assertTrue(self.rl.allow("a"))

    def test_idle_keys_swept(self):
        for i in range(50):
            self.rl.allow(f"k{i}")
        self.clock.t += 25
        self.rl.allow("x")
        self.assertEqual(list(self.rl._calls), ["x"])

    def test_zero_max_calls(self):
        rl = RateLimiter(0, 1, clock=self.clock)
        self.assertFalse(rl.allow("a"))
        self.assertEqual(rl._calls, {})

    def test_invalid_args(self):
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)
        with self.assertRaises(ValueError):
            RateLimiter(-1, 1)


if __name__ == "__main__":
    unittest.main()
