import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its accepted calls
    (at most max_calls of them). Rejected calls are not recorded, so a client
    hammering the API cannot extend its own lockout or grow memory.

    `clock` is a zero-argument callable returning monotonic seconds; it is
    injectable so tests need no real sleeping.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of accepted timestamps
        self._lock = threading.Lock()
        self._next_sweep = None

    def allow(self, key):
        with self._lock:
            now = self._clock()
            self._sweep(now)
            window = self._calls.get(key)
            if window is None:
                window = self._calls[key] = deque()
            self._expire(window, now)
            if len(window) >= self.max_calls:
                if not window:  # max_calls <= 0: don't retain empty entries
                    del self._calls[key]
                return False
            window.append(now)
            return True

    def _expire(self, window, now):
        cutoff = now - self.period
        while window and window[0] <= cutoff:
            window.popleft()

    def _sweep(self, now):
        """Drop idle keys periodically so many distinct keys can't leak memory."""
        if self._next_sweep is None:
            self._next_sweep = now + self.period
            return
        if now < self._next_sweep:
            return
        self._next_sweep = now + self.period
        for k in list(self._calls):
            w = self._calls[k]
            self._expire(w, now)
            if not w:
                del self._calls[k]
