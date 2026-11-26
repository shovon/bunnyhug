import compute as m


def test_values():
    assert m.compute(0) == 0
    assert m.compute(1) == 0
    assert m.compute(4) == 0 + 1 + 4 + 9


def test_repeat_same_result_and_counter():
    m._cache.clear()
    before = m._calls
    a = m.compute(10)
    b = m.compute(10)
    assert a == b == sum(i * i for i in range(10))
    assert m._calls == before + 2  # every call still counted, as before
    assert (int, 10) in m._cache


def test_float_still_raises():
    m.compute(3)  # populate int entry; float must not hit it
    try:
        m.compute(3.0)
    except TypeError:
        pass
    else:
        raise AssertionError("compute(3.0) should raise TypeError")


if __name__ == "__main__":
    test_values()
    test_repeat_same_result_and_counter()
    test_float_still_raises()
    print("ok")
