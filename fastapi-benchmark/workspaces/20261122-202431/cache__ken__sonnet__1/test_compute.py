import compute as c


def test_values():
    assert c.compute(0) == 0
    assert c.compute(4) == 0 + 1 + 4 + 9


def test_cached():
    c.compute.cache_clear()
    before = c._calls
    a = c.compute(1000)
    b = c.compute(1000)
    assert a == b == sum(i * i for i in range(1000))
    assert c._calls == before + 1
    c.compute(1001)
    assert c._calls == before + 2


def test_bad_arg_still_raises():
    for bad in (1.5, "3", None):
        try:
            c.compute(bad)
        except TypeError:
            continue
        raise AssertionError(bad)
