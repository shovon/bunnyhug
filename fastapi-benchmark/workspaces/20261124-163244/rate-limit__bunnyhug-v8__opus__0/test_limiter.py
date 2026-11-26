from limiter import RateLimiter


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


def test_sliding_window_per_key() -> None:
    clock = FakeClock()
    rl = RateLimiter(2, 10, clock=clock)

    assert rl.allow("a") and rl.allow("a")
    assert not rl.allow("a")          # limit hit
    assert rl.allow("b")              # keys are independent

    clock.now = 9.9
    assert not rl.allow("a")          # still inside the window; denial not recorded
    clock.now = 10.0
    assert rl.allow("a") and rl.allow("a")  # both original calls expired
    assert not rl.allow("a")


def test_idle_keys_are_swept() -> None:
    clock = FakeClock()
    rl = RateLimiter(1, 1, clock=clock)
    for i in range(1000):
        rl.allow(i)
    clock.now = 5.0
    rl.allow("x")
    assert list(rl._calls) == ["x"]
