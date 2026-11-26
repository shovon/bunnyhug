from functools import lru_cache

_calls = 0


@lru_cache(maxsize=1024)
def _sum_of_squares(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized. `_calls` still counts every call to `compute`, as before.
    """
    global _calls
    _calls += 1
    return _sum_of_squares(n)
