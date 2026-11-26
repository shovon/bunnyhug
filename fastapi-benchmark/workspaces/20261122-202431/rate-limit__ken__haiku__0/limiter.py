import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        # ken: one dict entry per key, never evicted; prune idle keys when
        # len(self._calls) > 10k measured to matter (unbounded key growth).
        self._calls = {}  # key -> deque of monotonic times of allowed calls

    def allow(self, key):
        now = time.monotonic()
        calls = self._calls.get(key)
        if calls is None:
            calls = self._calls[key] = deque()
        cutoff = now - self.period
        while calls and calls[0] <= cutoff:
            calls.popleft()
        if len(calls) >= self.max_calls:
            return False
        calls.append(now)
        return True
