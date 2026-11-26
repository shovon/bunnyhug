import threading
import time
from collections import deque
from typing import Callable, Deque, Dict, Hashable


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key.

    Sliding-window log: each key keeps the timestamps of its allowed calls
    within the last `period` seconds. A call is allowed while fewer than
    `max_calls` such timestamps remain. Denied calls are not recorded, so a
    client that keeps hammering the API does not extend its own lockout.
    """

    def __init__(
        self,
        max_calls: int,
        period: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if max_calls < 1:
            raise ValueError("max_calls must be at least 1")
        if period <= 0:
            raise ValueError("period must be positive")
        self.max_calls = max_calls
        self.period = period
        self._clock = clock
        self._calls: Dict[Hashable, Deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: Hashable) -> bool:
        with self._lock:
            now = self._clock()
            window_start = now - self.period
            calls = self._calls.setdefault(key, deque())
            # Drop timestamps that have left the window.
            while calls and calls[0] <= window_start:
                calls.popleft()
            if len(calls) >= self.max_calls:
                return False
            calls.append(now)
            return True
