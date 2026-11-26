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
        self.assertEqual(sum_amount(path), 15.0)

    def test_column_order_does_not_matter(self):
        path = self._write("amount,id,region\n3,1,east\n7,2,west\n")
        self.assertEqual(sum_amount(path), 10.0)

    def test_empty_data_returns_zero(self):
        path = self._write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_skips_blank_and_non_numeric_amounts(self):
        path = self._write("id,amount\n1,5\n2,\n3,abc\n4,  \n5,2\n")
        self.assertEqual(sum_amount(path), 7.0)

    def test_skips_nan_and_inf(self):
        path = self._write("id,amount\n1,5\n2,nan\n3,inf\n4,-inf\n")
        self.assertEqual(sum_amount(path), 5.0)

    def test_skips_short_rows(self):
        path = self._write("id,region,amount\n1,east,5\n2,west\n3,north,1\n")
        self.assertEqual(sum_amount(path), 6.0)

    def test_skips_blank_lines_and_tolerates_extra_fields(self):
        path = self._write("id,amount\n1,5,extra\n\n2,6\n")
        self.assertEqual(sum_amount(path), 11.0)

    def test_strips_utf8_bom(self):
        path = self._write("﻿id,amount\n1,8\n")
        self.assertEqual(sum_amount(path), 8.0)

    def test_negative_amounts(self):
        path = self._write("id,amount\n1,10\n2,-4\n")
        self.assertEqual(sum_amount(path), 6.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,5\n")
        with self.assertRaises(ValueError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
