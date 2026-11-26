import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        # key -> timestamps of allowed calls in the window, oldest first.
        # Denied calls are not recorded, so a blocked client recovers as
        # soon as its oldest allowed call ages out.
        self._hits = {}

    # ken: idle keys are never evicted; memory is O(keys * max_calls). Sweep
    # idle keys or switch to fixed-window counters when distinct keys exceed
    # 100k measured.
    def allow(self, key):
        now = time.monotonic()
        hits = self._hits.get(key)
        if hits is None:
            hits = self._hits[key] = deque()
        cutoff = now - self.period
        while hits and hits[0] <= cutoff:
            hits.popleft()
        if len(hits) >= self.max_calls:
            return False
        hits.append(now)
        return True
