from functools import lru_cache

_calls = 0


@lru_cache(maxsize=None)
def _compute_cached(n):
    """Expensive pure computation, memoized per argument."""
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; repeated calls with the same argument return the cached result."""
    global _calls
    _calls += 1
    return _compute_cached(n)
