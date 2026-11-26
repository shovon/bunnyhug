import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps timestamps of its allowed calls within
    the last `period` seconds. Rejected calls are not recorded, so an abusive
    client that keeps hammering recovers as soon as its oldest allowed call
    ages out. Thread-safe.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 0:
            raise ValueError("max_calls must be >= 0")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of allowed-call timestamps
        self._lock = threading.Lock()
        self._next_sweep = clock() + period

    def allow(self, key):
        with self._lock:
            now = self._clock()
            cutoff = now - self.period

            # Periodically drop idle keys so memory doesn't grow without bound
            # when many distinct keys (e.g. IPs) are seen.
            if now >= self._next_sweep:
                for k in [k for k, q in self._calls.items()
                          if not q or q[-1] <= cutoff]:
                    del self._calls[k]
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
