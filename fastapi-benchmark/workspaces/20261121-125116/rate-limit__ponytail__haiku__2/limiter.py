import threading
import time
from collections import defaultdict, deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        # shortcut: keys are never evicted, so memory grows with distinct keys; add a periodic sweep of empty deques once keys are unbounded (e.g. per-IP on a public API).
        self._calls = defaultdict(deque)  # key -> monotonic timestamps of allowed calls
        self._lock = threading.Lock()
    def allow(self, key):
        now = time.monotonic()
        with self._lock:
            calls = self._calls[key]
            while calls and now - calls[0] >= self.period:
                calls.popleft()
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True
