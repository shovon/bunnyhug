import threading
import time
from collections import defaultdict, deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._calls = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.monotonic()
        with self._lock:
            q = self._calls[key]
            while q and q[0] <= now - self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False  # rejected calls aren't recorded, so they don't extend the block
            q.append(now)
            return True
        # shortcut: idle keys are never evicted, so memory grows with distinct keys; add a sweep if keys are unbounded
