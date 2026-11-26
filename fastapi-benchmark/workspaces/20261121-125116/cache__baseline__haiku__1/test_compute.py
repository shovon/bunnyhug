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

    def test_results_match_uncached_reference(self):
        for n in [-5, 0, 1, 2, 10, 1000]:
            self.assertEqual(compute(n), _reference(n))

    def test_repeated_calls_do_not_recompute(self):
        first = compute(500)
        self.assertIn(500, compute_module._cache)
        # Poison the cache: a recomputation would overwrite this value.
        compute_module._cache[500] = "sentinel"
        self.assertEqual(compute(500), "sentinel")
        self.assertEqual(first, _reference(500))

    def test_call_counter_still_counts_every_call(self):
        compute(3)
        compute(3)
        compute(4)
        self.assertEqual(compute_module._calls, 3)

    def test_non_int_arguments_bypass_cache(self):
        self.assertEqual(compute(True), 0)
        self.assertNotIn(True, compute_module._cache)
        with self.assertRaises(TypeError):
            compute(1.0)
        with self.assertRaises(TypeError):
            compute([1])

    def test_float_does_not_hit_int_cache_entry(self):
        compute(1)
        with self.assertRaises(TypeError):
            compute(1.0)


if __name__ == "__main__":
    unittest.main()
