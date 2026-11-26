import compute as m


def test_repeated_calls_compute_once_and_match_uncached():
    m.compute.cache_clear()
    before = m._calls
    expected = m.compute.__wrapped__(10)  # uncached original
    assert m.compute(10) == expected == 285
    assert m.compute(10) == expected
    assert m._calls - before == 2  # one for __wrapped__, one for the first cached miss
