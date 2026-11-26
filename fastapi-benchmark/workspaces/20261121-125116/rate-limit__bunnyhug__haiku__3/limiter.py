import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its *allowed* calls
    from the last `period` seconds. Denied calls are not recorded, so a
    client that keeps hammering the API cannot extend its own lockout.

    `clock` is injectable (a zero-argument callable returning seconds) so the
    window can be driven deterministically in tests. It defaults to the
    monotonic clock, which is immune to wall-clock adjustments.
    """

    # Every this-many calls, drop state for keys whose window has emptied so
    # that a stream of one-off keys cannot grow memory without bound.
    _SWEEP_EVERY = 1024

    def __init__(self, max_calls, period, clock=time.monotonic):
        if max_calls < 1:
            raise ValueError("max_calls must be >= 1")
        if period <= 0:
            raise ValueError("period must be > 0")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._hits = {}
        self._lock = threading.Lock()
        self._calls_since_sweep = 0

    def allow(self, key):
        """Return True and record the call if `key` is under its limit, else False."""
        now = self._clock()
        with self._lock:
            self._calls_since_sweep += 1
            if self._calls_since_sweep >= self._SWEEP_EVERY:
                self._sweep(now)

            hits = self._hits.get(key)
            if hits is None:
                hits = deque()
                self._hits[key] = hits
            self._evict(hits, now)

            if len(hits) >= self.max_calls:
                return False
            hits.append(now)
            return True

    def _evict(self, hits, now):
        # A hit at time t counts toward the window while t > now - period.
        cutoff = now - self.period
        while hits and hits[0] <= cutoff:
            hits.popleft()

    def _sweep(self, now):
        self._calls_since_sweep = 0
        for key in list(self._hits):
            hits = self._hits[key]
            self._evict(hits, now)
            if not hits:
                del self._hits[key]
