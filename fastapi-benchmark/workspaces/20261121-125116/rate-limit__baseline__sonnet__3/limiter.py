import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its allowed calls
    (at most max_calls of them). Rejected calls are not recorded, so an
    abusive client hammering the API cannot extend its own lockout or grow
    memory. Thread-safe.
    """

    def __init__(self, max_calls, period, _clock=time.monotonic):
        if max_calls < 0:
            raise ValueError("max_calls must be >= 0")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = _clock
        self._calls = {}  # key -> deque of timestamps of allowed calls
        self._lock = threading.Lock()
        self._next_sweep = self._clock() + period

    def allow(self, key):
        now = self._clock()
        cutoff = now - self.period
        with self._lock:
            if now >= self._next_sweep:
                self._sweep(cutoff)
                self._next_sweep = now + self.period

            q = self._calls.get(key)
            if q is None:
                q = self._calls[key] = deque()
            while q and q[0] <= cutoff:
                q.popleft()

            if len(q) >= self.max_calls:
                if not q:
                    del self._calls[key]
                return False
            q.append(now)
            return True

    def _sweep(self, cutoff):
        """Drop keys with no calls in the current window (bounds memory)."""
        stale = [k for k, q in self._calls.items() if not q or q[-1] <= cutoff]
        for k in stale:
            del self._calls[k]
