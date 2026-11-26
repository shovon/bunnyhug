import functools

_calls = 0

# Bounded so memory stays capped when many distinct arguments are seen.
_CACHE_SIZE = 1024


def _sum_of_squares(n):
    """Pure, uncached computation."""
    total = 0
    for i in range(n):
        total += i * i
    return total


@functools.lru_cache(maxsize=_CACHE_SIZE)
def _sum_of_squares_cached(n):
    return _sum_of_squares(n)


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized for int arguments. Non-int arguments bypass the cache:
    lru_cache keys by hash/equality, so e.g. 1.0 would otherwise return the cached
    result for 1 instead of raising TypeError as the uncached code does.
    """
    global _calls
    _calls += 1
    if type(n) is not int:
        return _sum_of_squares(n)
    return _sum_of_squares_cached(n)
