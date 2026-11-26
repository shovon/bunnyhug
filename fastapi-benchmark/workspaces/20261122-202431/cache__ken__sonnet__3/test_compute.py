import compute as c


def test_values_match_brute_force():
    for n in (0, 1, 2, 10, 100):
        assert c.compute(n) == sum(i * i for i in range(n))


def test_repeated_calls_do_not_recompute():
    before = c._calls
    c.compute(1234)
    c.compute(1234)
    c.compute(1234)
    assert c._calls == before + 1


def test_distinct_args_each_computed():
    before = c._calls
    c.compute(5001)
    c.compute(5002)
    assert c._calls == before + 2


if __name__ == "__main__":
    test_values_match_brute_force()
    test_repeated_calls_do_not_recompute()
    test_distinct_args_each_computed()
    print("ok")
