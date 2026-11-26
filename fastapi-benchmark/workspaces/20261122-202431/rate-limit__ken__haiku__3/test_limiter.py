import unittest
from unittest import mock

import limiter
from limiter import RateLimiter


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class RateLimiterTest(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        patch = mock.patch.object(limiter.time, "monotonic", self.clock)
        patch.start()
        self.addCleanup(patch.stop)

    def test_allows_up_to_max_then_denies(self):
        rl = RateLimiter(3, 10)
        self.assertEqual([rl.allow("a") for _ in range(4)],
                         [True, True, True, False])

    def test_keys_are_independent(self):
        rl = RateLimiter(1, 10)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.assertTrue(rl.allow("b"))

    def test_window_slides(self):
        rl = RateLimiter(2, 10)
        self.assertTrue(rl.allow("a"))    # t=0
        self.clock.now += 5
        self.assertTrue(rl.allow("a"))    # t=5
        self.assertFalse(rl.allow("a"))   # full
        self.clock.now += 5               # t=10: t=0 hit has aged out
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.clock.now += 5               # t=15: t=5 hit has aged out
        self.assertTrue(rl.allow("a"))

    def test_denied_calls_do_not_extend_block(self):
        rl = RateLimiter(1, 10)
        self.assertTrue(rl.allow("a"))    # t=0
        self.clock.now += 5
        self.assertFalse(rl.allow("a"))   # denied at t=5, not recorded
        self.clock.now += 5               # t=10
        self.assertTrue(rl.allow("a"))

    def test_zero_max_calls_denies_everything(self):
        rl = RateLimiter(0, 10)
        self.assertFalse(rl.allow("a"))


if __name__ == "__main__":
    unittest.main()
