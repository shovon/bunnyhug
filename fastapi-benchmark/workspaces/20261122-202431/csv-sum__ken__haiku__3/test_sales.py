import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def write(self, data):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
            f.write(data)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_amount_column(self):
        p = self.write("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(p), 15.0)

    def test_amount_not_first_column(self):
        p = self.write("note,amount\nx,1\ny,2\n")
        self.assertEqual(sum_amount(p), 3.0)

    def test_skips_malformed_rows(self):
        p = self.write("id,amount\n1,10\n2,\n3,abc\n4\n5,nan\n6,inf\n7,5\n")
        self.assertEqual(sum_amount(p), 15.0)

    def test_header_only_is_zero(self):
        p = self.write("id,amount\n")
        self.assertEqual(sum_amount(p), 0.0)

    def test_bom_header(self):
        p = self.write("﻿id,amount\n1,3\n")
        self.assertEqual(sum_amount(p), 3.0)

    def test_missing_column_raises(self):
        p = self.write("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(p)


if __name__ == "__main__":
    unittest.main()
