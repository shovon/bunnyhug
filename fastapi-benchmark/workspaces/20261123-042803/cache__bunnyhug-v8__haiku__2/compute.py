from functools import lru_cache

_calls = 0


@lru_cache(maxsize=None)
def _compute(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; results are cached per argument. A bottleneck."""
    global _calls
    _calls += 1
    return _compute(n)
