import pytest

import compute as mod


@pytest.fixture(autouse=True)
def reset():
    mod.compute.cache_clear()
    mod._calls = 0
    yield
    mod.compute.cache_clear()


def reference(n):
    return sum(i * i for i in range(n))


@pytest.mark.parametrize("n", [0, 1, 2, 10, 1000, -5])
def test_results_match_uncached(n):
    assert mod.compute(n) == reference(n)
    assert mod.compute(n) == reference(n)


def test_repeated_calls_do_not_recompute():
    for _ in range(5):
        mod.compute(500)
    assert mod._calls == 1


def test_distinct_args_computed_separately():
    mod.compute(3)
    mod.compute(4)
    mod.compute(3)
    assert mod._calls == 2


def test_invalid_input_still_raises_and_is_not_cached():
    with pytest.raises(TypeError):
        mod.compute(2.5)
    with pytest.raises(TypeError):
        mod.compute(2.5)
