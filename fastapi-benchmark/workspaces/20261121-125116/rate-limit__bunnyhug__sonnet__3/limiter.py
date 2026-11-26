import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps timestamps of its allowed calls within
    the last `period` seconds. Rejected calls are not recorded, so a throttled
    client regains capacity as soon as its oldest allowed call ages out.

    `clock` is injectable (returns seconds, monotonic) so tests need no sleeping.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of timestamps of allowed calls
        self._lock = threading.Lock()
        self._last_sweep = clock()

    def allow(self, key):
        with self._lock:
            now = self._clock()
            self._sweep(now)
            window = self._calls.get(key)
            if window is None:
                window = deque()
            self._evict(window, now)
            if len(window) >= self.max_calls:
                if not window:
                    self._calls.pop(key, None)
                return False
            window.append(now)
            self._calls[key] = window
            return True

    def _evict(self, window, now):
        cutoff = now - self.period
        while window and window[0] <= cutoff:
            window.popleft()

    def _sweep(self, now):
        # Bound memory from many distinct keys: at most once per period,
        # drop keys whose windows have fully expired.
        if now - self._last_sweep < self.period:
            return
        self._last_sweep = now
        for k in list(self._calls):
            window = self._calls[k]
            self._evict(window, now)
            if not window:
                del self._calls[k]
