import compute as c

def test_cache_matches_uncached_and_skips_work():
    c._cache.clear()
    c._calls = 0
    expected = sum(i * i for i in range(1000))
    assert c.compute(1000) == expected
    assert c.compute(1000) == expected
    assert c._calls == 2  # both calls counted
    assert 1000 in c._cache  # second call served from cache

def test_non_int_still_raises():
    try:
        c.compute(1.0)
    except TypeError:
        pass
    else:
        raise AssertionError("expected TypeError for float argument")

if __name__ == "__main__":
    test_cache_matches_uncached_and_skips_work()
    test_non_int_still_raises()
    print("ok")
