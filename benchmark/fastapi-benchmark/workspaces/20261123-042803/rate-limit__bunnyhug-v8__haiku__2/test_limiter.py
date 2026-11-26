import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


class RateLimiterTest(unittest.TestCase):
    def test_sliding_window_per_key(self):
        clock = FakeClock()
        limiter = RateLimiter(max_calls=2, period=10, clock=clock)

        self.assertTrue(limiter.allow("a"))   # t=0
        clock.now = 5
        self.assertTrue(limiter.allow("a"))   # t=5
        clock.now = 6
        self.assertFalse(limiter.allow("a"))  # window full: t=0,5 within (-4, 6]
        self.assertTrue(limiter.allow("b"))   # other keys have their own window

        clock.now = 10
        self.assertTrue(limiter.allow("a"))   # t=0 expired exactly at now-period
        clock.now = 10.5
        self.assertFalse(limiter.allow("a"))  # t=5 and t=10 still in window
        clock.now = 15
        self.assertTrue(limiter.allow("a"))   # t=5 expired


if __name__ == "__main__":
    unittest.main()
