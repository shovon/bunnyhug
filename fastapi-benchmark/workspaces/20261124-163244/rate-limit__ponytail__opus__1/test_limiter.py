from unittest.mock import patch

from limiter import RateLimiter


def test_sliding_window_per_key():
    t = [1000.0]
    with patch("limiter.time.monotonic", lambda: t[0]):
        rl = RateLimiter(2, 10)
        assert rl.allow("a") and rl.allow("a")
        assert not rl.allow("a")
        assert rl.allow("b")  # keys are independent
        t[0] += 5
        assert not rl.allow("a")  # still inside window
        t[0] += 5
        assert rl.allow("a")  # first two calls expired
        t[0] += 100
        rl.allow("c")
        assert set(rl._calls) == {"c"}  # idle keys swept


if __name__ == "__main__":
    test_sliding_window_per_key()
    print("ok")
