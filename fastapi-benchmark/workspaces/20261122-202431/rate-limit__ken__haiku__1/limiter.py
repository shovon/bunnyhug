import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        # ken: keys are never evicted; memory grows with distinct keys ever seen.
        # Upgrade to a sweep of empty deques when key count is measured high.
        self._hits = {}  # key -> deque of times of allowed calls, oldest first
        self._now = time.monotonic  # injectable clock, swapped out in tests

    def allow(self, key):
        now = self._now()
        hits = self._hits.setdefault(key, deque())
        cutoff = now - self.period
        while hits and hits[0] <= cutoff:  # drop calls that left the window
            hits.popleft()
        if len(hits) >= self.max_calls:
            return False
        hits.append(now)
        return True
