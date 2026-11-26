import compute as m


def reference(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def test_results_match_reference():
    for n in [-3, 0, 1, 2, 10, 100, 1000]:
        assert m.compute(n) == reference(n), n


def test_repeated_calls_hit_cache():
    m._compute.cache_clear()
    before = m._calls
    first = m.compute(500)
    for _ in range(4):
        assert m.compute(500) == first
    assert m._calls == before + 5          # every call still counted
    info = m._compute.cache_info()
    assert info.misses == 1 and info.hits == 4


def test_bad_input_still_raises():
    before = m._calls
    try:
        m.compute("x")
        raise AssertionError("expected TypeError")
    except TypeError:
        pass
    assert m._calls == before + 1          # counted before failing, as originally


if __name__ == "__main__":
    test_results_match_reference()
    test_repeated_calls_hit_cache()
    test_bad_input_still_raises()
    print("ok")
