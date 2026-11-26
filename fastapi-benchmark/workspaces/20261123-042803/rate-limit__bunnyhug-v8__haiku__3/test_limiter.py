import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


class RateLimiterTest(unittest.TestCase):
    def test_allows_max_calls_then_denies_within_period(self):
        clock = FakeClock()
        limiter = RateLimiter(max_calls=2, period=10, clock=clock)
        self.assertEqual([limiter.allow("a") for _ in range(3)], [True, True, False])

    def test_keys_are_limited_independently(self):
        clock = FakeClock()
        limiter = RateLimiter(max_calls=1, period=10, clock=clock)
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))
        self.assertTrue(limiter.allow("b"))

    def test_calls_are_allowed_again_once_they_leave_the_window(self):
        clock = FakeClock()
        limiter = RateLimiter(max_calls=2, period=10, clock=clock)
        self.assertTrue(limiter.allow("a"))  # t=0
        clock.now = 5
        self.assertTrue(limiter.allow("a"))  # t=5
        clock.now = 9.9
        self.assertFalse(limiter.allow("a"))  # t=0 call still in window
        clock.now = 10
        self.assertTrue(limiter.allow("a"))  # t=0 call has aged out
        self.assertFalse(limiter.allow("a"))  # window holds t=5 and t=10


if __name__ == "__main__":
    unittest.main()
