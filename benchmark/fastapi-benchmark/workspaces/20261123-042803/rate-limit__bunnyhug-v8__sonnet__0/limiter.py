import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding window log: only allowed calls are recorded, so each key holds at
    most max_calls timestamps and rejected calls never extend the penalty.
    """
    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}
        self._lock = threading.Lock()

    def allow(self, key):
        with self._lock:
            now = self._clock()
            # Drop keys whose newest call has aged out, bounding memory.
            if len(self._calls) > 1024:
                self._calls = {
                    k: q for k, q in self._calls.items() if now - q[-1] < self.period
                }
            q = self._calls.setdefault(key, deque())
            while q and now - q[0] >= self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False
            q.append(now)
            return True
