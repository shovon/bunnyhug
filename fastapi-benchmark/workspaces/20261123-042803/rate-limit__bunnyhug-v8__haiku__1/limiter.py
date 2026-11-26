import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the monotonic timestamps of its
    allowed calls. A call is allowed if fewer than max_calls allowed calls
    fall within the last `period` seconds. Denied calls are not recorded,
    so a client that keeps retrying cannot extend its own lockout.
    """

    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._calls = {}
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.monotonic()
        cutoff = now - self.period
        with self._lock:
            calls = self._calls.setdefault(key, deque())
            # A call at time t counts while now - t < period.
            while calls and calls[0] <= cutoff:
                calls.popleft()
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True
