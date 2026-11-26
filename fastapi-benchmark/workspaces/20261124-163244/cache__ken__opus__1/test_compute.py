import compute as m


def test_compute():
    m.compute.cache_clear()
    m._calls = 0
    for n in (0, 1, 5, 100):
        assert m.compute(n) == sum(i * i for i in range(n))
    assert m._calls == 4
    for n in (0, 1, 5, 100):
        m.compute(n)
    assert m._calls == 4  # repeats hit the cache


if __name__ == "__main__":
    test_compute()
    print("ok")
