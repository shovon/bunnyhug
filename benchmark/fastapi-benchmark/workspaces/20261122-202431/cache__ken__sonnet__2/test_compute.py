import compute as c


def test_values_and_cache():
    c.compute.cache_clear()
    c._calls = 0
    assert c.compute(5) == 0 + 1 + 4 + 9 + 16
    assert c.compute(5) == 30
    assert c._calls == 1
    assert c.compute(0) == 0
    assert c._calls == 2


if __name__ == "__main__":
    test_values_and_cache()
    print("ok")
