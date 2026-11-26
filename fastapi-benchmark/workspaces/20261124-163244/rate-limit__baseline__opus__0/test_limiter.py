import threading

import pytest

from limiter import RateLimiter


class FakeClock:
    def __init__(self, t=1000.0):
        self.t = t

    def __call__(self):
        return self.t

    def advance(self, dt):
        self.t += dt


def test_allows_up_to_max_then_blocks():
    clock = FakeClock()
    rl = RateLimiter(3, 10, clock=clock)
    assert [rl.allow("a") for _ in range(5)] == [True, True, True, False, False]


def test_keys_are_independent():
    clock = FakeClock()
    rl = RateLimiter(1, 10, clock=clock)
    assert rl.allow("a")
    assert not rl.allow("a")
    assert rl.allow("b")


def test_window_slides():
    clock = FakeClock()
    rl = RateLimiter(2, 10, clock=clock)
    assert rl.allow("a")          # t=0
    clock.advance(5)
    assert rl.allow("a")          # t=5
    assert not rl.allow("a")
    clock.advance(5)              # t=10: first call expires
    assert rl.allow("a")
    assert not rl.allow("a")
    clock.advance(4.9)            # t=14.9: t=5 call still live
    assert not rl.allow("a")
    clock.advance(0.1)            # t=15
    assert rl.allow("a")


def test_no_boundary_burst():
    clock = FakeClock()
    rl = RateLimiter(3, 10, clock=clock)
    clock.advance(9.9)
    assert all(rl.allow("a") for _ in range(3))
    clock.advance(0.2)  # would be a new fixed window; sliding window still blocks
    assert not rl.allow("a")


def test_rejected_calls_do_not_extend_lockout():
    clock = FakeClock()
    rl = RateLimiter(1, 10, clock=clock)
    assert rl.allow("a")
    for _ in range(100):
        clock.advance(0.05)
        assert not rl.allow("a")
    assert len(rl._calls["a"]) == 1
    clock.advance(5)  # t=10 since the only allowed call
    assert rl.allow("a")


def test_idle_keys_are_swept():
    clock = FakeClock()
    rl = RateLimiter(5, 10, clock=clock)
    for i in range(1000):
        rl.allow(f"ip-{i}")
    clock.advance(11)
    rl.allow("fresh")
    assert set(rl._calls) == {"fresh"}


def test_thread_safety():
    rl = RateLimiter(50, 60)
    results = []
    lock = threading.Lock()

    def worker():
        local = [rl.allow("k") for _ in range(100)]
        with lock:
            results.extend(local)

    threads = [threading.Thread(target=worker) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sum(results) == 50


@pytest.mark.parametrize("max_calls,period", [(0, 1), (-1, 1), (1, 0), (1, -5), (1, float("nan")), (1, float("inf"))])
def test_invalid_args_value(max_calls, period):
    with pytest.raises(ValueError):
        RateLimiter(max_calls, period)


@pytest.mark.parametrize("max_calls,period", [(1.5, 1), (True, 1), ("3", 1), (1, "1")])
def test_invalid_args_type(max_calls, period):
    with pytest.raises(TypeError):
        RateLimiter(max_calls, period)
