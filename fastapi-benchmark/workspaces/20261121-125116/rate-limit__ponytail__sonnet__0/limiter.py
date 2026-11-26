import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._calls = {}  # key -> deque of allowed-call timestamps
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.monotonic()
        with self._lock:
            q = self._calls.setdefault(key, deque())
            while q and now - q[0] >= self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False  # rejected calls are not recorded, so they don't extend the block
            q.append(now)
            return True
        # shortcut: idle keys are never evicted, so memory grows with distinct keys; add periodic cleanup if keys are unbounded


if __name__ == "__main__":
    r = RateLimiter(2, 0.2)
    assert [r.allow("a") for _ in range(3)] == [True, True, False]
    assert r.allow("b")  # keys are independent
    time.sleep(0.25)
    assert r.allow("a")  # window slid
    print("ok")
