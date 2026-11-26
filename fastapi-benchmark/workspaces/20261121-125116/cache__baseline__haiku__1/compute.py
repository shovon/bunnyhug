_calls = 0
_cache = {}


def _compute_uncached(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results for exact ``int`` arguments are memoized, so repeated calls with the
    same argument do not recompute. ``_calls`` still counts every call, as before.
    Other argument types bypass the cache so their behavior (including errors)
    is unchanged.
    """
    global _calls
    _calls += 1
    if type(n) is not int:
        return _compute_uncached(n)
    result = _cache.get(n)
    if result is None:
        result = _compute_uncached(n)
        _cache[n] = result
    return result
