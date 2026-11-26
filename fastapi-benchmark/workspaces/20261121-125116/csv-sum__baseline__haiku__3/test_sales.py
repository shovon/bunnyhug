import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def _write(self, text):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_amount_column(self):
        path = self._write("id,amount\n1,10.5\n2,4.5\n")
        self.assertAlmostEqual(sum_amount(path), 15.0)

    def test_amount_column_not_first(self):
        path = self._write("id,region,amount\n1,east,3\n2,west,7\n")
        self.assertAlmostEqual(sum_amount(path), 10.0)

    def test_skips_non_numeric_and_empty_amounts(self):
        path = self._write("id,amount\n1,5\n2,abc\n3,\n4,2.5\n")
        self.assertAlmostEqual(sum_amount(path), 7.5)

    def test_skips_short_rows(self):
        path = self._write("id,region,amount\n1,east,5\n2\n3,west\n4,north,1\n")
        self.assertAlmostEqual(sum_amount(path), 6.0)

    def test_skips_non_finite_values(self):
        path = self._write("id,amount\n1,nan\n2,inf\n3,-inf\n4,2\n")
        self.assertAlmostEqual(sum_amount(path), 2.0)

    def test_handles_whitespace_and_negatives(self):
        path = self._write("id, amount \n1, 10 \n2,-4\n")
        self.assertAlmostEqual(sum_amount(path), 6.0)

    def test_handles_utf8_bom(self):
        path = self._write("﻿id,amount\n1,8\n")
        self.assertAlmostEqual(sum_amount(path), 8.0)

    def test_header_only_returns_zero(self):
        path = self._write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_empty_file_returns_zero(self):
        path = self._write("")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,5\n")
        with self.assertRaises(KeyError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
