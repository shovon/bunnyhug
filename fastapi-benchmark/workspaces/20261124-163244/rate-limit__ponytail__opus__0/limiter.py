import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._calls = {}  # key -> deque of timestamps of allowed calls
        self._lock = threading.Lock()
        self._next_sweep = time.monotonic() + period

    def allow(self, key):
        # Sliding-window log: exact, no burst at window edges.
        now = time.monotonic()
        cutoff = now - self.period
        with self._lock:
            if now >= self._next_sweep:
                # Drop idle keys so one-off clients (e.g. spoofed IPs) can't grow memory forever.
                self._calls = {k: q for k, q in self._calls.items() if q[-1] > cutoff}
                self._next_sweep = now + self.period
            q = self._calls.setdefault(key, deque())
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.max_calls:
                return False  # rejected calls don't count, so clients recover once they back off
            q.append(now)
            return True
