import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Uses a sliding-window log: for each key we keep the timestamps of the
    allowed calls within the last ``period`` seconds (at most ``max_calls``
    of them), so a client can never exceed the limit in any window, including
    across fixed-window boundaries.

    Rejected calls are not recorded, so per-key memory is bounded by
    ``max_calls`` no matter how hard a client hammers the API. Keys that have
    been idle for a full period are swept periodically so that a flood of
    distinct keys (e.g. spoofed client IDs) cannot grow memory without bound.

    Thread-safe.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if not isinstance(max_calls, int) or isinstance(max_calls, bool) or max_calls < 1:
            raise ValueError("max_calls must be a positive integer")
        if not period > 0:
            raise ValueError("period must be positive")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock  # monotonic: immune to wall-clock jumps
        self._calls = {}  # key -> deque of allowed-call timestamps (oldest first)
        self._lock = threading.Lock()
        self._last_sweep = clock()

    def allow(self, key):
        """Return True if a call for ``key`` is allowed now, else False."""
        with self._lock:
            now = self._clock()
            cutoff = now - self.period

            if now - self._last_sweep >= self.period:
                self._sweep(cutoff)
                self._last_sweep = now

            calls = self._calls.get(key)
            if calls is None:
                calls = self._calls[key] = deque()
            else:
                while calls and calls[0] <= cutoff:
                    calls.popleft()

            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True

    def _sweep(self, cutoff):
        # A key whose newest timestamp has expired has no live calls.
        stale = [k for k, d in self._calls.items() if not d or d[-1] <= cutoff]
        for k in stale:
            del self._calls[k]
