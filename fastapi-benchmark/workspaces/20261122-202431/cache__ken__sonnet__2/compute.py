from functools import lru_cache

_calls = 0
@lru_cache(maxsize=None)  # ken: unbounded; set maxsize if distinct n grows large in practice
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
