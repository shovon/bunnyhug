import compute as mod


def setup_function():
    mod.compute.cache_clear()
    mod._calls = 0


def test_results_unchanged():
    for n in (0, 1, 2, 5, 100):
        assert mod.compute(n) == sum(i * i for i in range(n))


def test_repeated_calls_do_not_recompute():
    first = mod.compute(1000)
    for _ in range(10):
        assert mod.compute(1000) == first
    assert mod._calls == 1


def test_distinct_arguments_are_computed_separately():
    mod.compute(10)
    mod.compute(20)
    mod.compute(10)
    assert mod._calls == 2
