import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Uses a sliding-window log: each key keeps the timestamps of its accepted
    calls within the last `period` seconds. A call is allowed only if fewer
    than `max_calls` accepted calls fall inside that window. Rejected calls
    are not recorded, so a blocked client regains capacity as soon as its
    oldest accepted call ages out.

    `clock` is injected (defaults to time.monotonic) so the limiter can be
    driven deterministically in tests.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be >= 1")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._log = {}
        self._lock = threading.Lock()

    def allow(self, key):
        """Return True if a call for `key` is within the limit, else False."""
        with self._lock:
            now = self._clock()
            cutoff = now - self.period
            calls = self._log.get(key)
            if calls is None:
                calls = deque()
                self._log[key] = calls
            while calls and calls[0] <= cutoff:
                calls.popleft()
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True
