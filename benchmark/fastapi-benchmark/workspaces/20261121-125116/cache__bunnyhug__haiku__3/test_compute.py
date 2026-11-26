import unittest

import compute as compute_module
from compute import compute


class ComputeTests(unittest.TestCase):
    def setUp(self):
        compute_module._compute_cached.cache_clear()
        compute_module._calls = 0

    def test_matches_reference_values(self):
        self.assertEqual(compute(0), 0)
        self.assertEqual(compute(1), 0)
        self.assertEqual(compute(4), 0 + 1 + 4 + 9)
        self.assertEqual(compute(10), sum(i * i for i in range(10)))

    def test_repeated_calls_do_not_recompute(self):
        compute(1000)
        compute(1000)
        compute(1000)
        info = compute_module._compute_cached.cache_info()
        self.assertEqual(info.misses, 1)
        self.assertEqual(info.hits, 2)

    def test_call_counter_still_counts_every_call(self):
        compute(5)
        compute(5)
        compute(7)
        self.assertEqual(compute_module._calls, 3)

    def test_invalid_argument_raises_type_error(self):
        with self.assertRaises(TypeError):
            compute(2.5)
        with self.assertRaises(TypeError):
            compute("3")


if __name__ == "__main__":
    unittest.main()
