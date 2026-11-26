from limiter import RateLimiter


class FakeClock:
    def __init__(self) -> None:
        self.t = 0.0

    def __call__(self) -> float:
        return self.t


def test_limit_per_key_and_sliding_window() -> None:
    clock = FakeClock()
    rl = RateLimiter(2, 10, clock=clock)

    assert rl.allow("a") and rl.allow("a")
    assert not rl.allow("a")          # third call within window rejected
    assert rl.allow("b")              # keys are independent

    clock.t = 9.999
    assert not rl.allow("a")          # still inside the window
    clock.t = 10.0
    assert rl.allow("a") and rl.allow("a")  # both t=0 calls expired exactly at period
    assert not rl.allow("a")


def test_idle_keys_are_swept() -> None:
    clock = FakeClock()
    rl = RateLimiter(1, 1, clock=clock)
    for i in range(100):
        rl.allow(i)
    clock.t = 5.0
    rl.allow("fresh")
    assert set(rl._calls) == {"fresh"}
