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
        path = self._write("id,amount\n1,10.5\n2,4.5\n3,-5\n")
        self.assertAlmostEqual(sum_amount(path), 10.0)

    def test_skips_blank_and_non_numeric_amounts(self):
        path = self._write("id,amount\n1,10\n2,\n3,abc\n4,  5  \n")
        self.assertAlmostEqual(sum_amount(path), 15.0)

    def test_skips_short_rows(self):
        path = self._write("id,name,amount\n1,a,7\n2,b\n3\n")
        self.assertAlmostEqual(sum_amount(path), 7.0)

    def test_skips_nan_and_infinity(self):
        path = self._write("amount\n1\nnan\ninf\n-inf\n2\n")
        self.assertAlmostEqual(sum_amount(path), 3.0)

    def test_handles_utf8_bom_and_padded_header(self):
        path = self._write("﻿ id , amount \n1,2\n3,4\n")
        self.assertAlmostEqual(sum_amount(path), 6.0)

    def test_quoted_fields_with_commas_in_other_columns(self):
        path = self._write('id,name,amount\n1,"Smith, J",9.99\n')
        self.assertAlmostEqual(sum_amount(path), 9.99)

    def test_header_only_returns_zero(self):
        path = self._write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_empty_file_returns_zero(self):
        path = self._write("")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
