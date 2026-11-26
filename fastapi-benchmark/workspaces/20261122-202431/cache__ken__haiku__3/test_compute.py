import unittest

import compute as cm


def reference(n):
    return sum(i * i for i in range(n))


class ComputeTests(unittest.TestCase):
    def test_matches_reference(self):
        for n in [-3, 0, 1, 2, 10, 1000]:
            self.assertEqual(cm.compute(n), reference(n))

    def test_repeated_calls_return_same_value(self):
        first = cm.compute(500)
        self.assertEqual(cm.compute(500), first)
        self.assertEqual(cm.compute(500), first)

    def test_second_call_is_served_from_cache(self):
        sentinel = object()
        cm._cache[777] = sentinel
        self.assertIs(cm.compute(777), sentinel)

    def test_calls_counter_still_counts_every_call(self):
        before = cm._calls
        cm.compute(3)
        cm.compute(3)
        self.assertEqual(cm._calls, before + 2)

    def test_exceptions_unchanged(self):
        with self.assertRaises(TypeError):
            cm.compute(1.5)


if __name__ == "__main__":
    unittest.main()
