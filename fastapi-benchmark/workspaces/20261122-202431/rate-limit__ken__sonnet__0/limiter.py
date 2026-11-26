import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self.clock = clock
        self.lock = threading.Lock()
        # ken: one timestamp deque per key; keys are never evicted, so memory
        # grows with distinct keys. Add a periodic sweep when measured to matter.
        self.calls = {}

    def allow(self, key):
        # Sliding window log: exact, no boundary burst. Rejected calls are not
        # recorded, so a hammering client recovers `period` after its last allowed call.
        with self.lock:
            now = self.clock()
            q = self.calls.setdefault(key, deque())
            while q and q[0] <= now - self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True


if __name__ == "__main__":
    t = [0.0]
    r = RateLimiter(3, 10, clock=lambda: t[0])
    assert [r.allow("a") for _ in range(4)] == [True, True, True, False]
    assert r.allow("b")              # keys are independent
    t[0] = 9.9
    assert not r.allow("a")          # still inside window; denial didn't extend it
    t[0] = 10.0
    assert r.allow("a")              # first call aged out exactly at period
    assert not RateLimiter(0, 1).allow("x")
    print("ok")
