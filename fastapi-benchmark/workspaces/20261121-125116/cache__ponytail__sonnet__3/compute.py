from functools import cache

_calls = 0
@cache  # shortcut: unbounded cache, switch to lru_cache(maxsize=N) if distinct n values grow large
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
