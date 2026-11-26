_calls = 0
_cache = {}


def _compute_uncached(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized per argument. `_calls` still counts every invocation,
    cached or not, so observable behavior is unchanged.
    """
    global _calls
    _calls += 1
    # Only plain ints are cached. Other types (e.g. float, which makes range()
    # raise TypeError, or values that compare equal to ints such as 2.0) are
    # computed directly so their behavior is exactly the same as before.
    if type(n) is not int:
        return _compute_uncached(n)
    try:
        return _cache[n]
    except KeyError:
        result = _compute_uncached(n)
        _cache[n] = result
        return result
