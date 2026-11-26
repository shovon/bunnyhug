import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: a call is allowed if fewer than max_calls allowed
    calls happened in the last `period` seconds. Rejected calls are not
    recorded, so a throttled client recovers as soon as old calls expire.

    `clock` is injectable (monotonic seconds) for deterministic tests.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of allowed-call timestamps
        self._lock = threading.Lock()
        self._last_sweep = clock()

    def allow(self, key):
        with self._lock:
            now = self._clock()
            self._sweep(now)
            cutoff = now - self.period
            window = self._calls.get(key)
            if window is not None:
                while window and window[0] <= cutoff:
                    window.popleft()
            if self.max_calls <= 0:
                return False
            if window is None:
                window = self._calls[key] = deque()
            if len(window) >= self.max_calls:
                return False
            window.append(now)
            return True

    def _sweep(self, now):
        """Drop idle keys once per period so memory stays bounded."""
        if now - self._last_sweep < self.period:
            return
        self._last_sweep = now
        cutoff = now - self.period
        for k in [k for k, w in self._calls.items() if not w or w[-1] <= cutoff]:
            del self._calls[k]
