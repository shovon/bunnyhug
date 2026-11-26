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
        for _ in range(3):
            self.assertTrue(self.rl.allow("a"))
        self.clock.t += 9.9
        self.assertFalse(self.rl.allow("a"))
        self.clock.t += 0.2
        self.assertTrue(self.rl.allow("a"))

    def test_rejections_do_not_extend_block(self):
        for _ in range(3):
            self.rl.allow("a")
        for _ in range(10):
            self.clock.t += 0.9
            self.rl.allow("a")
        self.clock.t = 1000.0 + 10.0
        self.assertTrue(self.rl.allow("a"))

    def test_idle_keys_swept(self):
        self.rl.allow("a")
        self.clock.t += 11
        self.rl.allow("b")
        self.assertNotIn("a", self.rl._calls)

    def test_invalid_args(self):
        with self.assertRaises(ValueError):
            RateLimiter(0, 1)
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)


if __name__ == "__main__":
    unittest.main()
