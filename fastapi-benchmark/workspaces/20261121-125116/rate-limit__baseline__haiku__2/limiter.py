import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Uses a sliding-window log: each key keeps the timestamps of its recent
    allowed calls. A call is allowed if fewer than max_calls allowed calls
    fall within the last `period` seconds. Denied calls are not recorded, so
    a client that keeps hammering the API does not extend its own lockout.

    Thread-safe. `clock` is injectable for testing and defaults to
    time.monotonic, so wall-clock adjustments cannot reset or extend windows.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._lock = threading.Lock()
        self._calls = {}  # key -> deque of timestamps of allowed calls

    def allow(self, key):
        """Return True if a call for `key` is permitted now, else False."""
        with self._lock:
            now = self._clock()
            window_start = now - self.period
            calls = self._calls.get(key)
            if calls is None:
                calls = self._calls[key] = deque()

            # Evict timestamps that have aged out of the window.
            while calls and calls[0] <= window_start:
                calls.popleft()

            if len(calls) < self.max_calls:
                calls.append(now)
                return True
            return False
