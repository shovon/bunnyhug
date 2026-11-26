import functools

_calls = 0


# typed=True keeps e.g. compute(1.0) from being served by a cached compute(1),
# so type-dependent behavior (such as range() rejecting floats) is unchanged.
@functools.lru_cache(maxsize=None, typed=True)
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
