import threading
import time
from collections import deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Uses an exact sliding-window log: for each key we keep the timestamps of
    the calls that were *allowed* within the last ``period`` seconds. A call is
    allowed only if fewer than ``max_calls`` such timestamps remain, so no
    window of length ``period`` ever contains more than ``max_calls`` allowed
    calls (no fixed-window boundary bursts).

    Hardening for use on a public API:
      * Rejected calls are not recorded, so per-key memory is bounded by
        ``max_calls`` no matter how hard a client hammers the endpoint.
      * Keys whose calls have all expired are swept periodically, so a flood
        of distinct keys (e.g. spoofed IPs) cannot grow memory without bound.
      * A monotonic clock is used, so wall-clock adjustments can't reset or
        extend limits.
      * All state is guarded by a lock, so concurrent requests can't race
        past the limit.
    """

    def __init__(self, max_calls, period, clock=time.monotonic):
        if isinstance(max_calls, bool) or not isinstance(max_calls, int):
            raise TypeError("max_calls must be an int")
        if max_calls < 1:
            raise ValueError("max_calls must be >= 1")
        if isinstance(period, bool) or not isinstance(period, (int, float)):
            raise TypeError("period must be a number")
        if not period > 0 or period != period or period == float("inf"):
            raise ValueError("period must be a positive, finite number")

        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls = {}  # key -> deque of allowed-call timestamps (ascending)
        self._lock = threading.Lock()
        self._last_sweep = clock()

    def allow(self, key):
        """Return True if a call for ``key`` is allowed now, else False."""
        with self._lock:
            now = self._clock()
            cutoff = now - self.period

            # Amortised cleanup of idle keys: at most once per period, cost
            # O(number of keys), so O(1) amortised per call.
            if now - self._last_sweep >= self.period:
                self._sweep(cutoff)
                self._last_sweep = now

            calls = self._calls.get(key)
            if calls is None:
                calls = deque()
                self._calls[key] = calls
            else:
                while calls and calls[0] <= cutoff:
                    calls.popleft()

            if len(calls) >= self.max_calls:
                return False

            calls.append(now)
            return True

    def _sweep(self, cutoff):
        stale = [k for k, calls in self._calls.items() if not calls or calls[-1] <= cutoff]
        for k in stale:
            del self._calls[k]
