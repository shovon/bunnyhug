_calls = 0
_cache = {}
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    # Key includes type so compute(1.0) still raises like before instead of hitting compute(1)'s entry.
    key = (type(n), n)
    if key in _cache:
        return _cache[key]
    total = 0
    for i in range(n):
        total += i * i
    _cache[key] = total
    return total
