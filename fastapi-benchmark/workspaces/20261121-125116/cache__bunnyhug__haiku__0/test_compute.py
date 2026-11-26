import unittest

import compute as compute_module
from compute import compute


def _reference(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


class ComputeCacheTest(unittest.TestCase):
    def setUp(self):
        compute_module._cache.clear()
        compute_module._calls = 0

    def test_matches_uncached_reference(self):
        for n in [0, 1, 2, 5, 100, 1000]:
            self.assertEqual(compute(n), _reference(n))

    def test_repeated_calls_return_same_value(self):
        first = compute(50)
        for _ in range(5):
            self.assertEqual(compute(50), first)

    def test_repeated_calls_do_not_recompute(self):
        compute(10)
        compute(10)
        compute(10)
        self.assertEqual(len(compute_module._cache), 1)
        self.assertEqual(compute_module._calls, 3)

    def test_distinct_arguments_cached_separately(self):
        self.assertEqual(compute(3), _reference(3))
        self.assertEqual(compute(4), _reference(4))
        self.assertEqual(set(compute_module._cache), {3, 4})

    def test_invalid_argument_still_raises_and_is_not_cached(self):
        with self.assertRaises(TypeError):
            compute(2.5)
        self.assertNotIn(2.5, compute_module._cache)

    def test_negative_argument_returns_zero(self):
        self.assertEqual(compute(-5), 0)


if __name__ == "__main__":
    unittest.main()
