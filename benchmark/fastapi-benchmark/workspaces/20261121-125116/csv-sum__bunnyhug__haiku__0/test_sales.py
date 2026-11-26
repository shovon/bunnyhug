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

    def test_skips_malformed_rows(self):
        path = self._write(
            "id,amount\n"
            "1,10\n"
            "2,\n"            # blank amount
            "3,abc\n"         # non-numeric
            "4,nan\n"         # non-finite
            "5\n"             # short row, no amount cell
            "6,5\n"
        )
        self.assertEqual(sum_amount(path), 15.0)

    def test_handles_quoted_fields_and_extra_columns(self):
        path = self._write('id,name,amount\n1,"Smith, J",7\n')
        self.assertEqual(sum_amount(path), 7.0)

    def test_handles_bom_and_header_whitespace(self):
        path = self._write("﻿id, amount \n1,3\n")
        self.assertEqual(sum_amount(path), 3.0)

    def test_header_only_sums_to_zero(self):
        path = self._write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_empty_file_sums_to_zero(self):
        path = self._write("")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(path)

    def test_negative_and_fractional_values(self):
        path = self._write("amount\n-1.25\n0.25\n")
        self.assertEqual(sum_amount(path), -1.0)


if __name__ == "__main__":
    unittest.main()
