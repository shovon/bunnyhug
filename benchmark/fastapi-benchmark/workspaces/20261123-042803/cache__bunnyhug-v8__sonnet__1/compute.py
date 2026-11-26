from functools import lru_cache

_calls = 0


@lru_cache(maxsize=None, typed=True)  # typed: 2.0 must still raise in range(), not hit the cache entry for 2
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
