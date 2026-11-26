import compute as m


def reference(n):
    return sum(i * i for i in range(n))


def test_results_match_reference():
    for n in [-3, 0, 1, 2, 10, 500]:
        assert m.compute(n) == reference(n)


def test_repeated_calls_hit_cache():
    m._cache.clear()
    before = m._calls
    first = m.compute(1000)
    assert 1000 in m._cache
    for _ in range(5):
        assert m.compute(1000) == first
    assert m._calls == before + 6  # call counter still counts every call, as before


def test_non_int_behaviour_unchanged():
    m._cache.clear()
    assert m.compute(True) == reference(1)
    assert 1 not in m._cache  # bools bypass the cache
    try:
        m.compute(2.0)
    except TypeError:
        pass
    else:
        raise AssertionError("compute(2.0) should raise TypeError, as before")
    try:
        m.compute([1])
    except TypeError:
        pass
    else:
        raise AssertionError("compute([1]) should raise TypeError, as before")


if __name__ == "__main__":
    test_results_match_reference()
    test_repeated_calls_hit_cache()
    test_non_int_behaviour_unchanged()
    print("ok")
