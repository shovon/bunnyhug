import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its allowed calls
    within the last period seconds, so it holds at most max_calls entries.
    Denied calls are not recorded, so a client that keeps hammering gets
    let back in as soon as its old calls age out of the window.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1 or period <= 0:
            raise ValueError("max_calls must be >= 1 and period > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of timestamps, oldest first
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
        # Drop keys whose newest call has aged out, so a flood of one-shot
        # keys (spoofed client IDs) can't grow memory without bound.
        # ken: full scan once per period; amortized O(1) per call.
        for key in [k for k, q in self._calls.items() if q[-1] <= cutoff]:
            del self._calls[key]
