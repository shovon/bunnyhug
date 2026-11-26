import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its recent allowed
    calls. Denied calls are not recorded, so a throttled client regains access
    once its oldest allowed call leaves the window.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be at least 1")
        if period <= 0:
            raise ValueError("period must be positive")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of timestamps of allowed calls
        self._lock = threading.Lock()

    def allow(self, key):
        """Return True if a call for key is within limits, recording it; False otherwise."""
        now = self._clock()
        cutoff = now - self.period
        with self._lock:
            # Remove the key's entry while we work on it; it is put back only
            # if it still holds timestamps, so idle keys don't accumulate.
            calls = self._calls.pop(key, None) or deque()
            while calls and calls[0] <= cutoff:
                calls.popleft()
            allowed = len(calls) < self.max_calls
            if allowed:
                calls.append(now)
            if calls:
                self._calls[key] = calls
            return allowed
