import functools

_calls = 0

# ken: unbounded cache, one entry per distinct n; switch to lru_cache(maxsize=N) if memory grows measurably
@functools.cache
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
