from functools import lru_cache

_calls = 0


# typed=True keeps e.g. compute(1) and compute(1.0) separate, so a cached int
# result can't mask the TypeError the uncached version raises for a float.
# Exceptions are never cached, so error behavior is unchanged.
@lru_cache(maxsize=None, typed=True)
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
