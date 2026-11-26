import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key stores timestamps of its allowed calls
    (at most max_calls entries, so memory per key is bounded). Rejected
    calls are not recorded, so hammering the API doesn't extend a ban.
    Thread-safe; uses a monotonic clock so wall-clock changes don't matter.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be >= 1")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}
        self._lock = threading.Lock()
        self._last_sweep = clock()

    def allow(self, key):
        with self._lock:
            now = self._clock()
            cutoff = now - self.period

            # Periodically drop idle keys so unbounded distinct keys
            # (e.g. spoofed client IDs) can't grow memory forever.
            if now - self._last_sweep >= self.period:
                self._sweep(cutoff)
                self._last_sweep = now

            q = self._calls.get(key)
            if q is None:
                q = self._calls[key] = deque()
            while q and q[0] <= cutoff:
                q.popleft()

            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True

    def _sweep(self, cutoff):
        stale = [k for k, q in self._calls.items() if not q or q[-1] <= cutoff]
        for k in stale:
            del self._calls[k]
