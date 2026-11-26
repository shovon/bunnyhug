import functools

_calls = 0


@functools.lru_cache(maxsize=None, typed=True)
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized: repeated calls with the same argument return the
    cached value without recomputing. ``_calls`` counts actual computations.
    Use ``compute.cache_clear()`` to reset the cache.
    """
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
