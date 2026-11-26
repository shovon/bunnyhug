import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        # ken: dict of deques; idle keys are never evicted. sweep when key count > 100k measured
        self._calls = {}

    def allow(self, key):
        now = time.monotonic()
        calls = self._calls.get(key)
        if calls is None:
            calls = self._calls[key] = deque()
        # sliding window: drop timestamps that have aged out of the period
        cutoff = now - self.period
        while calls and calls[0] <= cutoff:
            calls.popleft()
        if len(calls) >= self.max_calls:
            return False  # rejected calls are not recorded
        calls.append(now)
        return True
