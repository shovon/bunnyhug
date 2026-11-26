from limiter import RateLimiter


class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


def test_limit_and_window():
    c = Clock()
    rl = RateLimiter(3, 10, clock=c)
    assert [rl.allow("a") for _ in range(4)] == [True, True, True, False]
    assert rl.allow("b")  # keys are independent
    c.t = 9.9
    assert not rl.allow("a")
    c.t = 10.0  # first three calls age out
    assert [rl.allow("a") for _ in range(4)] == [True, True, True, False]


def test_sliding_not_fixed_window():
    c = Clock()
    rl = RateLimiter(2, 10, clock=c)
    assert rl.allow("a")
    c.t = 5
    assert rl.allow("a")
    c.t = 10  # only the t=0 call expired
    assert rl.allow("a")
    assert not rl.allow("a")


def test_idle_keys_swept():
    c = Clock()
    rl = RateLimiter(1, 10, clock=c)
    for i in range(1000):
        rl.allow(i)
    c.t = 25
    rl.allow("x")
    assert list(rl._calls) == ["x"]


if __name__ == "__main__":
    test_limit_and_window()
    test_sliding_not_fixed_window()
    test_idle_keys_swept()
    print("ok")
