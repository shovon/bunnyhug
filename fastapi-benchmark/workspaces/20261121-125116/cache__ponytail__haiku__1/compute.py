from functools import lru_cache

_calls = 0
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1  # still counts every call, so the observable counter is unchanged
    return _compute(n)

# typed=True keeps 3 and 3.0 as separate keys, so 3.0 still raises TypeError as before.
@lru_cache(maxsize=None, typed=True)
def _compute(n):
    total = 0
    for i in range(n):
        total += i * i
    return total
