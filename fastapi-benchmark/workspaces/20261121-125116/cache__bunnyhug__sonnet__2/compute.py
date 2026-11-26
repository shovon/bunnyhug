from functools import lru_cache

_calls = 0


# typed=True keeps e.g. 1 and 1.0 / True as distinct keys, so a call that
# would raise (range(1.0)) is never satisfied by a cached result for 1.
# Exceptions are not cached, so failing calls behave exactly as before.
@lru_cache(maxsize=None, typed=True)
def compute(n):
    """Expensive pure function; called repeatedly with the same arguments. A bottleneck."""
    global _calls
    _calls += 1
    total = 0
    for i in range(n):
        total += i * i
    return total
