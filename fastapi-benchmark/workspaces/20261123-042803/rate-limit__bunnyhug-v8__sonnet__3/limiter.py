import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: only allowed calls are recorded, so memory per key is
    bounded by max_calls and rejected calls never extend the penalty.
    """
    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1 or period <= 0:
            raise ValueError("max_calls must be >= 1 and period > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}
        self._lock = threading.Lock()

    def allow(self, key):
        now = self._clock()
        cutoff = now - self.period
        with self._lock:
            # Evict keys whose window has fully expired so idle keys don't leak.
            if len(self._calls) > 1024:
                for k in [k for k, q in self._calls.items() if q[-1] <= cutoff]:
                    del self._calls[k]
            q = self._calls.setdefault(key, deque())
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True
