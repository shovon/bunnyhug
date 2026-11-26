import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Uses a sliding-window log: for each key, keep the timestamps of allowed
    calls within the last `period` seconds. A call is allowed while fewer than
    `max_calls` timestamps remain in the window. Denied calls are not recorded,
    so a blocked client regains capacity as soon as its oldest allowed call
    ages out of the window.

    `clock` is injected so the time source is controlled at the composition
    root (defaults to time.monotonic, which is immune to wall-clock jumps).
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be >= 1")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._windows = {}  # key -> deque of allowed-call timestamps
        self._lock = threading.Lock()

    def allow(self, key):
        """Return True if a call for `key` is within limit (and record it),
        False if the caller has exceeded the limit."""
        with self._lock:
            now = self._clock()
            window = self._windows.get(key)
            if window is None:
                window = deque()
                self._windows[key] = window
            cutoff = now - self.period
            while window and window[0] <= cutoff:
                window.popleft()
            if len(window) >= self.max_calls:
                return False
            window.append(now)
            return True
