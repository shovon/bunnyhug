_calls = 0
_cache = {}  # ken: unbounded dict; LRU-bound when distinct n grows large enough to matter

def _compute(n):
    total = 0
    for i in range(n):
        total += i * i
    return total

def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    if type(n) is not int:  # only exact ints are cached, so 2.0 and True still behave as before
        return _compute(n)
    if n not in _cache:
        _cache[n] = _compute(n)
    return _cache[n]
