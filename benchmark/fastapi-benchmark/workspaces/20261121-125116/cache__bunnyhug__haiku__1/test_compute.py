import unittest

import compute as compute_module
from compute import compute


def _reference(n):
    """Original, uncached implementation used as the oracle."""
    total = 0
    for i in range(n):
        total += i * i
    return total


class ComputeTests(unittest.TestCase):
    def setUp(self):
        compute_module._sum_of_squares_cached.cache_clear()

    def test_matches_reference_for_small_and_negative_inputs(self):
        for n in list(range(-5, 60)):
            with self.subTest(n=n):
                self.assertEqual(compute(n), _reference(n))

    def test_repeated_calls_return_same_result(self):
        first = compute(1000)
        for _ in range(5):
            self.assertEqual(compute(1000), first)

    def test_repeated_calls_hit_cache(self):
        compute(500)
        compute(500)
        compute(500)
        info = compute_module._sum_of_squares_cached.cache_info()
        self.assertEqual(info.misses, 1)
        self.assertEqual(info.hits, 2)

    def test_calls_counter_increments_on_every_call(self):
        before = compute_module._calls
        compute(10)
        compute(10)
        compute(7)
        self.assertEqual(compute_module._calls - before, 3)

    def test_non_int_arguments_keep_original_behavior(self):
        # Uncached path must still raise exactly as the original did.
        with self.assertRaises(TypeError):
            compute(1.0)
        with self.assertRaises(TypeError):
            compute([1])
        # Cache for int 1 must not leak into the float call above.
        self.assertEqual(compute(1), _reference(1))

    def test_bool_arguments_match_int_result(self):
        self.assertEqual(compute(True), _reference(True))
        self.assertEqual(compute(False), _reference(False))


if __name__ == "__main__":
    unittest.main()
