import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its recent allowed
    calls. A call is allowed while fewer than max_calls allowed calls fall
    within the last `period` seconds. Rejected calls are not recorded, so a
    client that keeps retrying does not extend its own lockout.

    Thread-safe. Keys whose window has fully expired are swept periodically
    so memory stays bounded by the number of recently active keys.
    """

    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._hits = {}
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def allow(self, key):
        now = time.monotonic()
        cutoff = now - self.period
        with self._lock:
            if now - self._last_sweep >= self.period:
                self._sweep(cutoff)
                self._last_sweep = now

            hits = self._hits.get(key)
            if hits is None:
                hits = deque()
                self._hits[key] = hits

            while hits and hits[0] <= cutoff:
                hits.popleft()

            if len(hits) >= self.max_calls:
                return False

            hits.append(now)
            return True

    def _sweep(self, cutoff):
        """Drop keys whose most recent allowed call is outside the window."""
        expired = [k for k, hits in self._hits.items() if not hits or hits[-1] <= cutoff]
        for k in expired:
            del self._hits[k]
