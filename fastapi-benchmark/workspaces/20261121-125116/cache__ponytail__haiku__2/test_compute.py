import compute as m


def test_results_match_uncached_formula():
    for n in range(0, 50):
        assert m.compute(n) == sum(i * i for i in range(n))


def test_repeat_call_is_served_from_cache():
    m._cache.clear()
    first = m.compute(1000)
    assert (int, 1000) in m._cache
    assert m.compute(1000) == first


def test_float_argument_still_raises():
    m.compute(3)
    try:
        m.compute(3.0)
    except TypeError:
        pass
    else:
        raise AssertionError("expected TypeError for float argument")


if __name__ == "__main__":
    test_results_match_uncached_formula()
    test_repeat_call_is_served_from_cache()
    test_float_argument_still_raises()
    print("ok")
