import compute as c


def test_cached():
    c.compute.cache_clear()
    c._calls = 0
    assert c.compute(10) == 285
    assert c.compute(10) == 285
    assert c._calls == 1
    assert c.compute(0) == 0
    assert c._calls == 2


def test_errors_not_cached():
    try:
        c.compute(-1.5)
    except TypeError:
        pass
    else:
        raise AssertionError("expected TypeError")


if __name__ == "__main__":
    test_cached()
    test_errors_not_cached()
    print("ok")
