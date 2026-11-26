import compute as m


def test_repeated_calls_compute_once_and_match():
    m.compute.cache_clear()
    before = m._calls
    first = m.compute(1000)
    assert m.compute(1000) == first == sum(i * i for i in range(1000))
    assert m._calls == before + 1
