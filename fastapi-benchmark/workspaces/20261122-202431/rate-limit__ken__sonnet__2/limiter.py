import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding window log: remember the timestamps of allowed calls per key.
    Rejected calls are not recorded, so a hammering client cannot extend
    its own lockout and each deque holds at most max_calls entries.
    """
    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self.clock = clock
        self.calls = {}  # key -> deque of timestamps of allowed calls
        # ken: one global lock; shard per key when contention is measured
        self.lock = threading.Lock()

    # ken: keys are never evicted; sweep idle keys when key count is measured too big
    def allow(self, key):
        with self.lock:
            now = self.clock()
            q = self.calls.setdefault(key, deque())
            while q and now - q[0] >= self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True


if __name__ == "__main__":
    t = [0.0]
    rl = RateLimiter(2, 10, clock=lambda: t[0])
    assert rl.allow("a") and rl.allow("a")
    assert not rl.allow("a")
    assert rl.allow("b")          # keys are independent
    t[0] = 9.9
    assert not rl.allow("a")      # rejected calls didn't extend the window
    t[0] = 10.0
    assert rl.allow("a")          # first call aged out exactly at period
    assert rl.allow("a")
    assert not rl.allow("a")
    assert not RateLimiter(0, 1).allow("x")
    print("ok")
