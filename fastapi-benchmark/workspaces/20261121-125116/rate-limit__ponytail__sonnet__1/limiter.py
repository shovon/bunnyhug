import threading
import time
from collections import defaultdict, deque


class RateLimiter:
    """Allow at most max_calls requests per period seconds, per key."""
    def __init__(self, max_calls, period):
        self.max_calls = max_calls
        self.period = period
        self._calls = defaultdict(deque)  # shortcut: idle keys never evicted, add a sweep if keys are unbounded
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.monotonic()
        with self._lock:
            q = self._calls[key]
            while q and now - q[0] >= self.period:
                q.popleft()
            if len(q) >= self.max_calls:
                return False  # rejected calls aren't recorded, so abusers recover once they back off
            q.append(now)
            return True


if __name__ == "__main__":
    rl = RateLimiter(2, 0.1)
    assert [rl.allow("a") for _ in range(3)] == [True, True, False]
    assert rl.allow("b")  # keys are independent
    time.sleep(0.11)
    assert rl.allow("a")  # window slid
