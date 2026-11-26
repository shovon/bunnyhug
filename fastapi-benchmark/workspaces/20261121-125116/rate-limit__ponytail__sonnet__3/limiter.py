import threading
import time
from collections import defaultdict, deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._calls = defaultdict(deque)  # key -> timestamps of allowed calls
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.monotonic()
        with self._lock:
            q = self._calls[key]
            while q and now - q[0] >= self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True
        # shortcut: idle keys are never evicted, so memory grows with distinct keys; add periodic cleanup if keys are unbounded.


if __name__ == "__main__":
    from unittest import mock

    rl = RateLimiter(2, 10)
    with mock.patch("time.monotonic") as t:
        t.return_value = 0
        assert rl.allow("a") and rl.allow("a") and not rl.allow("a")
        assert rl.allow("b")  # keys are independent
        t.return_value = 10  # window slid
        assert rl.allow("a")
    print("ok")
