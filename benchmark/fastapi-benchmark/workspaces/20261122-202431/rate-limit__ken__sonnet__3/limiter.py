import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self.clock = clock
        self.lock = threading.Lock()
        # ken: sliding-window log, one timestamp per allowed call per key;
        # keys are never evicted. Add a sweep when distinct keys grow past
        # what memory tolerates (measured).
        self.calls = {}

    def allow(self, key):
        with self.lock:
            now = self.clock()
            q = self.calls.setdefault(key, deque())
            while q and q[0] <= now - self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False  # rejected calls are not recorded
            q.append(now)
            return True
