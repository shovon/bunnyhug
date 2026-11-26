import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its admitted calls
    that fall within the last `period` seconds. Denied calls are not recorded,
    so a client that keeps retrying does not extend its own lockout.

    `clock` is injected so the composition root (or tests) controls time.
    Idle keys are swept periodically so that a client rotating through many
    keys cannot grow memory without bound.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be >= 1")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._log = {}  # key -> deque of admitted timestamps, oldest first
        self._lock = threading.Lock()
        self._last_sweep = clock()

    def allow(self, key):
        with self._lock:
            now = self._clock()
            self._maybe_sweep(now)
            calls = self._log.get(key)
            if calls is None:
                calls = self._log[key] = deque()
            _expire(calls, now - self.period)
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True

    def _maybe_sweep(self, now):
        if now - self._last_sweep < self.period:
            return
        window_start = now - self.period
        for key in list(self._log):
            calls = self._log[key]
            _expire(calls, window_start)
            if not calls:
                del self._log[key]
        self._last_sweep = now


def _expire(calls, window_start):
    """Drop timestamps at or before window_start (the window is half-open)."""
    while calls and calls[0] <= window_start:
        calls.popleft()
