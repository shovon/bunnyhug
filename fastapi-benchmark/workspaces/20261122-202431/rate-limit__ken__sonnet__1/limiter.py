import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding window log: remember the timestamps of allowed calls per key.
    Rejected calls are not recorded, so hammering doesn't extend the block.
    """
    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._lock = threading.Lock()
        # ken: keys are never evicted; sweep idle keys when memory is measured to grow.
        self._calls = {}

    def allow(self, key):
        with self._lock:
            now = self._clock()
            q = self._calls.setdefault(key, deque())
            while q and now - q[0] >= self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True


if __name__ == "__main__":
    t = [0.0]
    rl = RateLimiter(3, 10, clock=lambda: t[0])
    assert [rl.allow("a") for _ in range(4)] == [True, True, True, False]
    assert rl.allow("b")                      # keys are independent
    t[0] = 9.9
    assert not rl.allow("a")                  # rejected calls don't extend the window
    t[0] = 10.0
    assert [rl.allow("a") for _ in range(4)] == [True, True, True, False]
    assert not RateLimiter(0, 1).allow("x")
    print("ok")
