import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def _write(self, text, encoding="utf-8"):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding=encoding, newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_amount_column(self):
        path = self._write("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(path), 15.0)

    def test_amount_column_position_does_not_matter(self):
        path = self._write("amount,id,name\n3,1,a\n7,2,b\n")
        self.assertEqual(sum_amount(path), 10.0)

    def test_skips_blank_and_non_numeric_amounts(self):
        path = self._write("id,amount\n1,5\n2,\n3,abc\n4,  \n5,2\n")
        self.assertEqual(sum_amount(path), 7.0)

    def test_skips_nan_and_inf(self):
        path = self._write("id,amount\n1,5\n2,nan\n3,inf\n")
        self.assertEqual(sum_amount(path), 5.0)

    def test_skips_short_rows(self):
        path = self._write("id,amount\n1,5\n2\n\n3,4\n")
        self.assertEqual(sum_amount(path), 9.0)

    def test_handles_quoted_fields_with_commas(self):
        path = self._write('id,name,amount\n1,"Smith, J",8\n')
        self.assertEqual(sum_amount(path), 8.0)

    def test_handles_utf8_bom(self):
        path = self._write("﻿id,amount\n1,6\n", encoding="utf-8")
        self.assertEqual(sum_amount(path), 6.0)

    def test_header_only_returns_zero(self):
        path = self._write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,5\n")
        with self.assertRaises(ValueError):
            sum_amount(path)

    def test_empty_file_raises(self):
        path = self._write("")
        with self.assertRaises(ValueError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
