import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1 or period <= 0:
            raise ValueError("max_calls must be >= 1 and period > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}            # key -> deque of allowed-call timestamps, oldest first
        self._lock = threading.Lock()
        self._sweep_at = 1024

    def allow(self, key):
        # Sliding-window log: exact, no burst at window edges.
        # Each deque holds at most max_calls entries; denied calls are not recorded,
        # so a client hammering past the limit costs no extra memory.
        with self._lock:
            now = self._clock()
            cutoff = now - self.period
            q = self._calls.get(key)
            if q is None:
                q = self._calls[key] = deque()
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            if len(self._calls) > self._sweep_at:
                self._sweep(cutoff)
            return True

    def _sweep(self, cutoff):
        # ken: full scan of keys, amortized O(1) since threshold doubles with live size.
        # Without it, key churn (spoofed IPs, rotating tokens) grows the dict forever.
        for k in [k for k, q in self._calls.items() if not q or q[-1] <= cutoff]:
            del self._calls[k]
        self._sweep_at = max(1024, 2 * len(self._calls))
