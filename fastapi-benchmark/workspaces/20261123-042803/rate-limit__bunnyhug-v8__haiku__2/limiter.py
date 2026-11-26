import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: for each key, keep the timestamps of allowed calls
    within the last `period` seconds. Rejected calls are not recorded, so a
    client that keeps hammering the API does not extend its own lockout.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be at least 1")
        if period <= 0:
            raise ValueError("period must be positive")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of allowed-call timestamps
        self._lock = threading.Lock()

    def allow(self, key):
        now = self._clock()
        cutoff = now - self.period
        with self._lock:
            window = self._calls.get(key)
            if window is None:
                window = self._calls[key] = deque()
            while window and window[0] <= cutoff:
                window.popleft()
            if len(window) >= self.max_calls:
                return False
            window.append(now)
            return True
