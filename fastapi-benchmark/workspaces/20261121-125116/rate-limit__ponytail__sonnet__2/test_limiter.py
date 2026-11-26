import time
from limiter import RateLimiter


def test_limit_per_key_and_window_expiry():
    r = RateLimiter(2, 0.1)
    assert r.allow("a") and r.allow("a")
    assert not r.allow("a")
    assert r.allow("b")  # independent key
    time.sleep(0.12)
    assert r.allow("a")
