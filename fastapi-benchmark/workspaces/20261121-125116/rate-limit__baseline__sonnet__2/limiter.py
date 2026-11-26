import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its allowed calls
    within the last `period` seconds. Rejected calls are not recorded, so a
    client that keeps hammering is allowed again as soon as its oldest
    allowed call ages out. Thread-safe.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 0:
            raise ValueError("max_calls must be >= 0")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock  # monotonic: immune to wall-clock changes
        self._calls = {}  # key -> deque of allowed-call timestamps
        self._lock = threading.Lock()
        self._last_sweep = clock()

    def allow(self, key):
        now = self._clock()
        cutoff = now - self.period
        with self._lock:
            self._sweep(now, cutoff)
            q = self._calls.get(key)
            if q is None:
                q = self._calls[key] = deque()
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.max_calls:
                if not q:
                    del self._calls[key]  # max_calls == 0: don't retain key
                return False
            q.append(now)
            return True

    def _sweep(self, now, cutoff):
        """Periodically drop idle keys so memory stays bounded."""
        if now - self._last_sweep < self.period:
            return
        self._last_sweep = now
        for k in [k for k, q in self._calls.items() if not q or q[-1] <= cutoff]:
            del self._calls[k]
