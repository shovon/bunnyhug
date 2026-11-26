import unittest

import compute as compute_module
from compute import compute


class ComputeCacheTest(unittest.TestCase):
    def setUp(self):
        compute_module._calls = 0
        compute_module._compute.cache_clear()

    def test_results_match_direct_formula(self):
        for n in range(0, 50):
            expected = sum(i * i for i in range(n))
            self.assertEqual(compute(n), expected)

    def test_negative_and_zero(self):
        self.assertEqual(compute(0), 0)
        self.assertEqual(compute(-5), 0)

    def test_repeated_calls_do_not_recompute(self):
        first = compute(1000)
        for _ in range(10):
            self.assertEqual(compute(1000), first)
        self.assertEqual(compute_module._compute.cache_info().misses, 1)
        self.assertEqual(compute_module._calls, 11)

    def test_distinct_arguments_are_computed_separately(self):
        self.assertEqual(compute(3), 0 + 1 + 4)
        self.assertEqual(compute(4), 0 + 1 + 4 + 9)
        self.assertEqual(compute_module._compute.cache_info().misses, 2)

    def test_typed_keys_keep_int_and_float_distinct(self):
        self.assertEqual(compute(3), 5)
        with self.assertRaises(TypeError):
            compute(3.0)


if __name__ == "__main__":
    unittest.main()
