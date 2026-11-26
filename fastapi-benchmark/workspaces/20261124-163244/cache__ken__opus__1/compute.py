from functools import cache

_calls = 0


# ken: unbounded cache; swap to lru_cache(maxsize=N) if distinct n grows memory measurably
@cache
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
