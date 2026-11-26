import functools

_calls = 0


@functools.lru_cache(maxsize=None, typed=True)
def _compute(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized per argument, so repeated calls with the same argument
    return the cached value instead of recomputing. ``_calls`` still counts every
    call to ``compute``, as it did before caching was added.
    """
    global _calls
    _calls += 1
    return _compute(n)
