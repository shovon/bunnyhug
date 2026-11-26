import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Uses a sliding window: each key keeps the timestamps of its recent allowed
    calls. A call is allowed while fewer than max_calls allowed calls fall
    within the last `period` seconds. Denied calls are not recorded, so a
    client that keeps retrying is not penalised beyond the window itself.

    Thread-safe. Keys whose window has fully expired are dropped: a key is
    pruned when it is checked, and every `period` seconds all idle keys are
    swept, so memory stays bounded by recently active keys.
    """

    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._hits = {}
        self._last_sweep = None
        self._lock = threading.Lock()

    def _prune(self, key, cutoff):
        hits = self._hits.get(key)
        if hits is None:
            return None
        while hits and hits[0] <= cutoff:
            hits.popleft()
        if not hits:
            del self._hits[key]
            return None
        return hits

    def _sweep(self, now):
        cutoff = now - self.period
        for key in list(self._hits):
            self._prune(key, cutoff)
        self._last_sweep = now

    def allow(self, key):
        """Return True if a call for `key` is allowed now, False if it is over the limit."""
        now = time.monotonic()
        with self._lock:
            if self._last_sweep is None:
                self._last_sweep = now
            elif now - self._last_sweep >= self.period:
                self._sweep(now)

            hits = self._prune(key, now - self.period)

            if self.max_calls <= 0:
                return False
            if hits is not None and len(hits) >= self.max_calls:
                return False

            if hits is None:
                hits = deque()
                self._hits[key] = hits
            hits.append(now)
            return True
