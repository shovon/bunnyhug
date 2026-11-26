_calls = 0  # counts every call, cached or not, as before
_cache = {}
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    # shortcut: cache is unbounded and only keys plain ints (so 1.0 still raises like range()), bound it if n takes many distinct values
    if type(n) is int and n in _cache:
        return _cache[n]
    total = 0
    for i in range(n):
        total += i * i
    if type(n) is int:
        _cache[n] = total
    return total
