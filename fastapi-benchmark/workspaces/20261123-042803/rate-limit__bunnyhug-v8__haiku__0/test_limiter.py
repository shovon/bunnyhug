import unittest

from limiter import RateLimiter


class FakeClock:
    def __init__(self, now=0.0):
        self.now = now

    def __call__(self):
        return self.now


class RateLimiterTest(unittest.TestCase):
    def test_allows_up_to_max_calls_then_denies(self):
        limiter = RateLimiter(3, 10, clock=FakeClock())
        self.assertEqual([limiter.allow("a") for _ in range(4)], [True, True, True, False])

    def test_window_slides_so_old_calls_expire(self):
        clock = FakeClock()
        limiter = RateLimiter(2, 10, clock=clock)
        self.assertTrue(limiter.allow("a"))  # t=0
        clock.now = 5
        self.assertTrue(limiter.allow("a"))  # t=5
        clock.now = 9
        self.assertFalse(limiter.allow("a"))  # t=0 still inside window
        clock.now = 10
        self.assertTrue(limiter.allow("a"))  # t=0 has expired

    def test_keys_are_limited_independently(self):
        limiter = RateLimiter(1, 10, clock=FakeClock())
        self.assertTrue(limiter.allow("a"))
        self.assertFalse(limiter.allow("a"))
        self.assertTrue(limiter.allow("b"))

    def test_denied_calls_are_not_recorded(self):
        clock = FakeClock()
        limiter = RateLimiter(1, 10, clock=clock)
        self.assertTrue(limiter.allow("a"))  # t=0
        clock.now = 5
        self.assertFalse(limiter.allow("a"))  # denied at t=5, must not extend lockout
        clock.now = 10
        self.assertTrue(limiter.allow("a"))

    def test_rejects_invalid_configuration(self):
        with self.assertRaises(ValueError):
            RateLimiter(0, 10)
        with self.assertRaises(ValueError):
            RateLimiter(1, 0)


if __name__ == "__main__":
    unittest.main()
