import compute as m


def test_cached():
    m.compute.cache_clear()
    m._calls = 0
    assert m.compute(10) == sum(i * i for i in range(10))
    assert m.compute(10) == 285
    assert m._calls == 1
    assert m.compute(0) == 0
    assert m._calls == 2


if __name__ == "__main__":
    test_cached()
    print("ok")
