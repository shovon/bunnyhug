from limiter import RateLimiter


def test_limiter():
    t = [0.0]
    r = RateLimiter(2, 10, clock=lambda: t[0])
    assert r.allow("a") and r.allow("a")
    assert not r.allow("a")
    assert r.allow("b")          # keys are independent
    t[0] = 5
    assert not r.allow("a")      # rejected calls didn't extend the window
    t[0] = 10
    assert r.allow("a")          # first two calls expired at t=10
    assert r.allow("a")
    assert not r.allow("a")


if __name__ == "__main__":
    test_limiter()
    print("ok")
