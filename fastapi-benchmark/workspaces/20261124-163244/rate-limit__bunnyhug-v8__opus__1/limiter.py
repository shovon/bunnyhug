import threading
import time
from collections import deque
from typing import Callable, Deque, Dict, Hashable


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its allowed calls
    within the last `period` seconds. Rejected calls are not recorded, so a
    key never holds more than `max_calls` timestamps no matter how hard it
    hammers the API. Idle keys are swept so memory stays bounded by the
    number of keys active within one period.
    """

    def __init__(
        self,
        max_calls: int,
        period: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if isinstance(max_calls, bool) or not isinstance(max_calls, int) or max_calls < 1:
            raise ValueError("max_calls must be a positive integer")
        if isinstance(period, bool) or not isinstance(period, (int, float)) or not period > 0:
            raise ValueError("period must be a positive number of seconds")
        self.max_calls = max_calls
        self.period = float(period)
        self._clock = clock
        self._calls: Dict[Hashable, Deque[float]] = {}
        self._lock = threading.Lock()
        self._next_sweep = clock() + self.period

    def allow(self, key: Hashable) -> bool:
        with self._lock:
            now = self._clock()
            cutoff = now - self.period
            if now >= self._next_sweep:
                self._sweep(cutoff)
                self._next_sweep = now + self.period

            calls = self._calls.get(key)
            if calls is None:
                calls = self._calls[key] = deque()
            while calls and calls[0] <= cutoff:
                calls.popleft()

            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True

    def _sweep(self, cutoff: float) -> None:
        """Drop keys whose most recent call has left the window."""
        stale = [k for k, calls in self._calls.items() if not calls or calls[-1] <= cutoff]
        for k in stale:
            del self._calls[k]
