import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        # shortcut: idle keys are never evicted from _calls, so memory grows with distinct keys (e.g. client IPs); add a periodic sweep of empty deques once that is a real load
        self._calls = {}  # key -> timestamps of allowed calls inside the window
        self._lock = threading.Lock()  # makes the check-and-append atomic across threads
    def allow(self, key):
        now = time.monotonic()
        with self._lock:
            calls = self._calls.setdefault(key, deque())
            while calls and now - calls[0] >= self.period:
                calls.popleft()
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True
