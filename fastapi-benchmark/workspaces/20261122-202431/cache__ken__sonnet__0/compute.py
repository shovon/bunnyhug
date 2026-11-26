import functools

_calls = 0
@functools.cache  # ken: unbounded; switch to lru_cache(maxsize=N) if distinct n grows large
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
