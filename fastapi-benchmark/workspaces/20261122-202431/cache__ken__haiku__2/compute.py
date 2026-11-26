from functools import lru_cache

_calls = 0


# ken: unbounded cache; bound it (lru_cache(maxsize=N)) when distinct n grows past ~10k measured
@lru_cache(maxsize=None)
def _compute(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def compute(n):
    """Expensive pure function; results cached per n. _calls still counts every call."""
    global _calls
    _calls += 1
    return _compute(n)
