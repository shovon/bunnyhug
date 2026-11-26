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
        self.rl = RateLimiter(3, 10, clock=self.clock)

    def test_allows_up_to_max_then_blocks(self):
        self.assertEqual([self.rl.allow("a") for _ in range(5)],
                         [True, True, True, False, False])

    def test_keys_are_independent(self):
        for _ in range(3):
            self.rl.allow("a")
        self.assertFalse(self.rl.allow("a"))
        self.assertTrue(self.rl.allow("b"))

    def test_recovers_after_period(self):
        for _ in range(3):
            self.rl.allow("a")
        self.clock.t = 9.9
        self.assertFalse(self.rl.allow("a"))
        self.clock.t = 10.0
        self.assertTrue(self.rl.allow("a"))

    def test_rejected_calls_do_not_extend_block(self):
        for _ in range(3):
            self.rl.allow("a")
        self.clock.t = 5
        self.assertFalse(self.rl.allow("a"))
        self.clock.t = 10
        self.assertTrue(self.rl.allow("a"))

    def test_sliding_window_not_fixed(self):
        self.clock.t = 9
        for _ in range(3):
            self.rl.allow("a")
        self.clock.t = 11  # a fixed window would reset; sliding must not
        self.assertFalse(self.rl.allow("a"))

    def test_expired_keys_are_swept(self):
        self.rl.allow("a")
        self.clock.t = 20
        self.rl.allow("b")
        self.assertNotIn("a", self.rl._calls)


if __name__ == "__main__":
    unittest.main()
