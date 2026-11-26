from functools import lru_cache

_calls = 0
# ken: unbounded cache; set maxsize when distinct n values grow past memory budget
# typed=True so compute(1.0) still raises TypeError like the uncached version, not hit compute(1)'s entry
@lru_cache(maxsize=None, typed=True)
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
