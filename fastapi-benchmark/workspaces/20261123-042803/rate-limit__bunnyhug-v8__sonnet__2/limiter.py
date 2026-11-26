import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: exact, thread-safe. Rejected calls are not recorded,
    so memory per key is bounded by max_calls and a throttled client cannot
    extend its own lockout by retrying.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 0 or period <= 0:
            raise ValueError("max_calls must be >= 0 and period > 0")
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
            calls = self._calls.get(key)
            if calls is None:
                if self.max_calls == 0:
                    return False
                calls = self._calls[key] = deque()
            self._expire(calls, now)
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True

    def _expire(self, calls, now):
        cutoff = now - self.period
        while calls and calls[0] <= cutoff:
            calls.popleft()

    def _sweep(self, now):
        # Drop idle keys once per period so one-off keys can't grow memory forever.
        if now - self._last_sweep < self.period:
            return
        self._last_sweep = now
        for k in list(self._calls):
            calls = self._calls[k]
            self._expire(calls, now)
            if not calls:
                del self._calls[k]
