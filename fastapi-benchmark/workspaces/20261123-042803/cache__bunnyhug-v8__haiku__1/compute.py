import functools

_calls = 0


@functools.lru_cache(maxsize=None)
def _sum_of_squares(n):
    """The expensive part, computed once per distinct n. Exceptions are not cached."""
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized per argument, so repeated calls with the same n return
    the cached value. Results are immutable ints, so sharing them is safe.
    """
    global _calls
    _calls += 1
    return _sum_of_squares(n)
