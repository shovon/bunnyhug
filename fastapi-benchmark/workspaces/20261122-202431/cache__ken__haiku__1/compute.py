_calls = 0
_cache = {}


def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    # Keyed by type too, so compute(3.0) still raises TypeError from range()
    # instead of returning the cached result for compute(3).
    key = (type(n), n)
    if key in _cache:
        return _cache[key]
    total = 0
    for i in range(n):
        total += i * i
    # ken: unbounded dict cache; add eviction when memory is measured as a problem
    _cache[key] = total
    return total
