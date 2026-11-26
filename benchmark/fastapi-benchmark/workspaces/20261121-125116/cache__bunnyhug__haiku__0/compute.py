_calls = 0
_cache = {}


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck.

    Results are memoized by argument. `_calls` still counts every invocation
    (cached or not) so observable behavior is unchanged. Exceptions are not
    cached, so invalid arguments raise exactly as before.
    """
    global _calls
    _calls += 1
    if n in _cache:
        return _cache[n]
    total = 0
    for i in range(n):
        total += i * i
    _cache[n] = total
    return total
