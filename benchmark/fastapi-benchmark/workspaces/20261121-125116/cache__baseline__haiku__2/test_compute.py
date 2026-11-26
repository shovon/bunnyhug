import unittest

import compute as cm


def reference(n):
    return sum(i * i for i in range(n))


class ComputeCacheTest(unittest.TestCase):
    def setUp(self):
        cm._cache.clear()
        cm._calls = 0

    def test_results_match_uncached_reference(self):
        for n in [-3, 0, 1, 2, 10, 1000]:
            self.assertEqual(cm.compute(n), reference(n))

    def test_repeated_calls_return_same_result(self):
        first = cm.compute(500)
        for _ in range(5):
            self.assertEqual(cm.compute(500), first)

    def test_repeated_calls_hit_cache(self):
        cm.compute(42)
        self.assertIn(42, cm._cache)
        cm._cache[42] = -1  # sentinel: a hit must return the stored value
        self.assertEqual(cm.compute(42), -1)

    def test_calls_counter_still_counts_every_call(self):
        cm.compute(7)
        cm.compute(7)
        cm.compute(8)
        self.assertEqual(cm._calls, 3)

    def test_float_argument_still_raises_type_error(self):
        with self.assertRaises(TypeError):
            cm.compute(2.0)
        # The float must not have been cached as a result for the int 2.
        self.assertNotIn(2.0, cm._cache)
        self.assertEqual(cm.compute(2), reference(2))


if __name__ == "__main__":
    unittest.main()
