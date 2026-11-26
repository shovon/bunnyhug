import functools

_calls = 0


@functools.lru_cache(maxsize=None, typed=True)
def _compute_uncached(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized per argument. `_calls` still counts every invocation of
    `compute`, exactly as before caching was introduced.
    """
    global _calls
    _calls += 1
    return _compute_uncached(n)
