import limiter


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def monotonic(self):
        return self.now


def run_with_clock(fn):
    clock = FakeClock()
    real_time = limiter.time
    limiter.time = clock
    try:
        fn(clock)
    finally:
        limiter.time = real_time


def test_allows_up_to_max_then_denies():
    def check(clock):
        rl = limiter.RateLimiter(max_calls=3, period=10)
        assert [rl.allow("a") for _ in range(4)] == [True, True, True, False]
    run_with_clock(check)


def test_keys_are_independent():
    def check(clock):
        rl = limiter.RateLimiter(max_calls=1, period=10)
        assert rl.allow("a") is True
        assert rl.allow("a") is False
        assert rl.allow("b") is True
    run_with_clock(check)


def test_window_slides():
    def check(clock):
        rl = limiter.RateLimiter(max_calls=2, period=10)
        clock.now = 0
        assert rl.allow("a") is True
        clock.now = 5
        assert rl.allow("a") is True
        clock.now = 9.9
        assert rl.allow("a") is False
        clock.now = 10          # first call (t=0) has aged out
        assert rl.allow("a") is True
        assert rl.allow("a") is False
        clock.now = 15         # call at t=5 has aged out
        assert rl.allow("a") is True
    run_with_clock(check)


def test_denied_calls_do_not_consume_quota():
    def check(clock):
        rl = limiter.RateLimiter(max_calls=1, period=10)
        assert rl.allow("a") is True
        for t in (1, 2, 3):
            clock.now = t
            assert rl.allow("a") is False
        clock.now = 10          # only the t=0 call counts
        assert rl.allow("a") is True
    run_with_clock(check)


if __name__ == "__main__":
    test_allows_up_to_max_then_denies()
    test_keys_are_independent()
    test_window_slides()
    test_denied_calls_do_not_consume_quota()
    print("ok")
