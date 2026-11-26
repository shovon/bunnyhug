import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def _write(self, text):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_well_formed_rows(self):
        path = self._write("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(path), 15.0)

    def test_skips_malformed_rows(self):
        path = self._write(
            "id,amount\n"
            "1,10\n"
            "2,\n"            # blank
            "3,abc\n"         # non-numeric
            "4,NaN\n"         # non-finite
            "5,Infinity\n"    # non-finite
            "6\n"             # short row, amount missing
            "7,5\n"
        )
        self.assertEqual(sum_amount(path), 15.0)

    def test_handles_bom_and_whitespace(self):
        path = self._write("﻿id, amount \n1, 2.25 \n")
        self.assertEqual(sum_amount(path), 2.25)

    def test_no_rows_returns_zero(self):
        path = self._write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
