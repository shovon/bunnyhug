import threading

import pytest

from limiter import RateLimiter


class FakeClock:
    def __init__(self, t=0.0):
        self.t = t

    def __call__(self):
        return self.t


def test_allows_up_to_max_then_rejects():
    clock = FakeClock()
    rl = RateLimiter(3, 10, clock=clock)
    assert [rl.allow("a") for _ in range(4)] == [True, True, True, False]


def test_keys_are_independent():
    clock = FakeClock()
    rl = RateLimiter(1, 10, clock=clock)
    assert rl.allow("a")
    assert rl.allow("b")
    assert not rl.allow("a")


def test_sliding_window_no_boundary_burst():
    clock = FakeClock()
    rl = RateLimiter(2, 10, clock=clock)
    clock.t = 9
    assert rl.allow("a") and rl.allow("a")
    clock.t = 11  # a fixed window would reset here; sliding must not
    assert not rl.allow("a")
    clock.t = 19
    assert rl.allow("a") and rl.allow("a")
    assert not rl.allow("a")


def test_rejected_calls_do_not_extend_lockout():
    clock = FakeClock()
    rl = RateLimiter(1, 10, clock=clock)
    assert rl.allow("a")
    clock.t = 5
    assert not rl.allow("a")
    clock.t = 10
    assert rl.allow("a")


def test_idle_keys_are_swept():
    clock = FakeClock()
    rl = RateLimiter(5, 10, clock=clock)
    for i in range(1000):
        rl.allow(f"k{i}")
    clock.t = 20
    rl.allow("fresh")
    assert set(rl._calls) == {"fresh"}


def test_thread_safety():
    rl = RateLimiter(100, 1000)
    results = []
    lock = threading.Lock()

    def worker():
        local = [rl.allow("x") for _ in range(50)]
        with lock:
            results.extend(local)

    threads = [threading.Thread(target=worker) for _ in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results.count(True) == 100


@pytest.mark.parametrize("max_calls,period", [(0, 1), (-1, 1), (1.5, 1), (1, 0), (1, -1)])
def test_invalid_args(max_calls, period):
    with pytest.raises(ValueError):
        RateLimiter(max_calls, period)
