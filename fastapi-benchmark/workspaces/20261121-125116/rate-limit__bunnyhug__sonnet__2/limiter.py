import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps timestamps of its allowed calls.
    Rejected calls are not recorded, so a throttled client regains access
    as soon as its oldest allowed call leaves the window.

    `clock` is an injectable monotonic time source (seconds) for testing.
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
            cutoff = now - self.period
            calls = self._calls.get(key)
            if calls is None:
                calls = self._calls[key] = deque()
            while calls and calls[0] <= cutoff:
                calls.popleft()
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True
