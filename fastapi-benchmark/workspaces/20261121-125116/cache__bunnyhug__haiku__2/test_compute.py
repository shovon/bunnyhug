import unittest

import compute as compute_module
from compute import compute


def reference(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


class ComputeCacheTests(unittest.TestCase):
    def setUp(self):
        compute_module._compute_uncached.cache_clear()
        compute_module._calls = 0

    def test_matches_reference_values(self):
        for n in range(0, 50):
            self.assertEqual(compute(n), reference(n))

    def test_repeated_calls_return_same_result(self):
        first = compute(1000)
        for _ in range(5):
            self.assertEqual(compute(1000), first)

    def test_repeated_calls_do_not_recompute(self):
        compute(200)
        compute(200)
        compute(200)
        info = compute_module._compute_uncached.cache_info()
        self.assertEqual(info.misses, 1)
        self.assertEqual(info.hits, 2)

    def test_calls_counter_counts_every_invocation(self):
        compute(5)
        compute(5)
        compute(7)
        self.assertEqual(compute_module._calls, 3)

    def test_negative_and_zero_arguments(self):
        self.assertEqual(compute(0), 0)
        self.assertEqual(compute(-3), 0)

    def test_float_argument_still_raises(self):
        # Cached int call must not make a float call silently succeed.
        compute(4)
        with self.assertRaises(TypeError):
            compute(4.0)

    def test_invalid_argument_still_raises(self):
        with self.assertRaises(TypeError):
            compute("abc")


if __name__ == "__main__":
    unittest.main()
