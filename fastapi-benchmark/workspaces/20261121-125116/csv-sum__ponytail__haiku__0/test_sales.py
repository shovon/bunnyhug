import os
import tempfile
import unittest
import warnings

from sales import sum_amount


def _csv(text):
    fd, path = tempfile.mkstemp(suffix=".csv")
    with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    return path


class SumAmountTests(unittest.TestCase):
    def tearDown(self):
        for p in getattr(self, "_paths", []):
            os.remove(p)

    def make(self, text):
        path = _csv(text)
        self._paths = getattr(self, "_paths", []) + [path]
        return path

    def test_sums_amount_column(self):
        p = self.make("id,amount\n1,10.10\n2,20.20\n")
        self.assertEqual(sum_amount(p), 30.30)

    def test_skips_malformed_rows_with_warning(self):
        p = self.make("id,amount\n1,5\n2,abc\n3,\n4\n5,nan\n6,7\n")
        with warnings.catch_warnings(record=True) as w:
            warnings.simplefilter("always")
            self.assertEqual(sum_amount(p), 12)
        self.assertEqual(len(w), 1)
        self.assertIn("skipped 4 row(s)", str(w[0].message))

    def test_handles_bom_and_column_order(self):
        p = self.make("﻿name,amount,id\nx,3,1\n")
        self.assertEqual(sum_amount(p), 3)

    def test_missing_amount_column_raises(self):
        p = self.make("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(p)

    def test_header_only_is_zero(self):
        p = self.make("id,amount\n")
        self.assertEqual(sum_amount(p), 0)


if __name__ == "__main__":
    unittest.main()
