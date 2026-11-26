import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding window log: only allowed calls are recorded, so each key's
    history is bounded by max_calls and rejected calls don't extend a ban.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1 or period <= 0:
            raise ValueError("max_calls must be >= 1 and period > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}
        self._lock = threading.Lock()
        self._next_sweep = clock() + period

    def allow(self, key):
        with self._lock:
            now = self._clock()
            cutoff = now - self.period
            if now >= self._next_sweep:
                self._sweep(cutoff)
                self._next_sweep = now + self.period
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
        # Drop idle keys so memory doesn't grow with distinct clients.
        stale = [k for k, q in self._calls.items() if not q or q[-1] <= cutoff]
        for k in stale:
            del self._calls[k]
