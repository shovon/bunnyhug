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

    def test_allows_up_to_max_calls_then_denies(self):
        rl = RateLimiter(3, 10)
        self.assertEqual([rl.allow("a") for _ in range(5)], [True, True, True, False, False])

    def test_keys_are_independent(self):
        rl = RateLimiter(1, 10)
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))
        self.assertTrue(rl.allow("b"))

    def test_window_slides_and_frees_capacity(self):
        rl = RateLimiter(2, 10)
        self.assertTrue(rl.allow("a"))      # t=0
        self.clock.advance(4)
        self.assertTrue(rl.allow("a"))      # t=4
        self.clock.advance(4)
        self.assertFalse(rl.allow("a"))     # t=8, both still in window
        self.clock.advance(2)               # t=10: the t=0 call has expired
        self.assertTrue(rl.allow("a"))
        self.assertFalse(rl.allow("a"))     # t=10, window holds t=4 and t=10

    def test_denied_calls_are_not_recorded(self):
        rl = RateLimiter(1, 10)
        self.assertTrue(rl.allow("a"))      # t=0
        self.clock.advance(5)
        self.assertFalse(rl.allow("a"))     # t=5 denied, must not extend window
        self.clock.advance(5)               # t=10
        self.assertTrue(rl.allow("a"))

    def test_expired_keys_are_removed(self):
        rl = RateLimiter(1, 10)
        rl.allow("a")
        self.clock.advance(10)
        rl.allow("a")
        self.assertEqual(len(rl._hits["a"]), 1)
        rl.allow("b")
        self.clock.advance(10)
        rl.allow("c")
        self.assertNotIn("b", rl._hits)

    def test_zero_max_calls_denies_everything(self):
        rl = RateLimiter(0, 10)
        self.assertFalse(rl.allow("a"))
        self.assertEqual(rl._hits, {})


if __name__ == "__main__":
    unittest.main()
