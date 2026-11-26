import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Uses a sliding-window log: each key keeps the timestamps of its recent
    allowed calls. A call is allowed if fewer than max_calls allowed calls for
    that key fall within the last `period` seconds. Denied calls are not
    recorded, so a throttled client cannot grow its own window.

    Thread-safe. Keys that have been idle for a full period are swept
    periodically so memory does not grow without bound across many clients.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be >= 1")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._lock = threading.Lock()
        self._windows = {}  # key -> deque of timestamps of allowed calls
        self._last_sweep = clock()

    def allow(self, key):
        """Return True if a call for `key` is allowed now, False if throttled."""
        with self._lock:
            now = self._clock()
            cutoff = now - self.period
            self._maybe_sweep(now)

            window = self._windows.get(key)
            if window is None:
                window = self._windows[key] = deque()
            while window and window[0] <= cutoff:
                window.popleft()

            if len(window) >= self.max_calls:
                return False
            window.append(now)
            return True

    def _maybe_sweep(self, now):
        """Drop keys with no allowed calls in the current window (at most once per period)."""
        if now - self._last_sweep < self.period:
            return
        self._last_sweep = now
        cutoff = now - self.period
        idle = [k for k, w in self._windows.items() if not w or w[-1] <= cutoff]
        for k in idle:
            del self._windows[k]
