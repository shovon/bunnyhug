import unittest
from unittest import mock

from limiter import RateLimiter


class FakeClock:
    def __init__(self, start=1000.0):
        self.now = start

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class RateLimiterTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        patcher = mock.patch("limiter.time.monotonic", side_effect=self.clock)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_allows_up_to_max_calls_then_rejects(self):
        rl = RateLimiter(max_calls=3, period=10)
        self.assertEqual([rl.allow("a") for _ in range(5)], [True, True, True, False, False])

    def test_window_slides_and_frees_capacity(self):
        rl = RateLimiter(max_calls=2, period=10)
        self.assertTrue(rl.allow("a"))      # t=0
        self.clock.advance(4)
        self.assertTrue(rl.allow("a"))      # t=4
        self.assertFalse(rl.allow("a"))     # t=4, window full
        self.clock.advance(6)               # t=10: t=0 call is now exactly `period` old
        self.assertTrue(rl.allow("a"))      # t=10
        self.assertFalse(rl.allow("a"))     # t=10, t=4 and t=10 still in window

    def test_keys_are_independent(self):
        rl = RateLimiter(max_calls=1, period=10)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.assertTrue(rl.allow("b"))

    def test_rejected_calls_do_not_consume_budget(self):
        rl = RateLimiter(max_calls=1, period=10)
        self.assertTrue(rl.allow("a"))      # t=0
        for _ in range(100):
            self.assertFalse(rl.allow("a"))
        self.clock.advance(10)
        self.assertTrue(rl.allow("a"))      # window reopens based on the allowed call only

    def test_expired_keys_are_swept(self):
        rl = RateLimiter(max_calls=1, period=10)
        rl.allow("gone")
        self.clock.advance(11)              # triggers sweep on next allow
        rl.allow("other")
        self.assertNotIn("gone", rl._hits)


if __name__ == "__main__":
    unittest.main()
