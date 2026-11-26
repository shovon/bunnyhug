from limiter import RateLimiter


def test_window_per_key():
    t = [0.0]
    rl = RateLimiter(2, 10, clock=lambda: t[0])
    assert rl.allow("a") and rl.allow("a")
    assert not rl.allow("a")
    assert rl.allow("b")  # keys are independent
    t[0] = 9.9
    assert not rl.allow("a")  # rejected calls don't extend the window
    t[0] = 10.0
    assert rl.allow("a")  # oldest call aged out exactly at period
