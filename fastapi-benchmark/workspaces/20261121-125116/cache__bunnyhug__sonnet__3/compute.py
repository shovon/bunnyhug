from functools import lru_cache

_calls = 0


# typed=True keeps e.g. 1 and 1.0 as separate keys, so a call that used to
# raise (range(1.0)) can't be satisfied by a cached result for 1.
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
