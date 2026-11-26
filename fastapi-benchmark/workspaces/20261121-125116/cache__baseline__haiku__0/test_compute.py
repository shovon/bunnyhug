import unittest

import compute as compute_module
from compute import compute


def reference(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


class ComputeCacheTest(unittest.TestCase):
    def setUp(self):
        compute_module._compute_cached.cache_clear()
        compute_module._calls = 0

    def test_results_match_original_implementation(self):
        for n in [-3, 0, 1, 2, 10, 100]:
            self.assertEqual(compute(n), reference(n))

    def test_repeated_calls_do_not_recompute(self):
        compute(50)
        compute(50)
        compute(50)
        info = compute_module._compute_cached.cache_info()
        self.assertEqual(info.misses, 1)
        self.assertEqual(info.hits, 2)

    def test_call_counter_still_counts_every_call(self):
        compute(5)
        compute(5)
        compute(7)
        self.assertEqual(compute_module._calls, 3)

    def test_float_argument_is_not_served_from_int_cache(self):
        compute(4)
        with self.assertRaises(TypeError):
            compute(4.0)

    def test_unhashable_argument_raises_type_error(self):
        with self.assertRaises(TypeError):
            compute([1, 2])


if __name__ == "__main__":
    unittest.main()
