import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._calls = {}  # key -> deque of timestamps of allowed calls (sliding window)
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def allow(self, key):
        now = time.monotonic()
        cutoff = now - self.period
        with self._lock:
            # Drop idle keys once per period so a flood of distinct keys can't grow memory forever.
            if now - self._last_sweep >= self.period:
                self._calls = {k: q for k, q in self._calls.items() if q and q[-1] > cutoff}
                self._last_sweep = now
            q = self._calls.setdefault(key, deque())
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.max_calls:
                return False  # rejected calls aren't recorded, so memory per key stays <= max_calls
            q.append(now)
            return True
