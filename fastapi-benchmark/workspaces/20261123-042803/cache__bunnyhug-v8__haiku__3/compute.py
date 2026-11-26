_calls = 0
_cache = {}

def _compute_uncached(n):
    total = 0
    for i in range(n):
        total += i * i
    return total

def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. Results are memoized."""
    global _calls
    _calls += 1  # still counts every call, cached or not, so observable behavior is unchanged
    try:
        return _cache[n]
    except KeyError:
        pass
    result = _compute_uncached(n)  # raises exactly as before for invalid n; nothing is cached then
    _cache[n] = result
    return result
