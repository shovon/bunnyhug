import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def _csv(self, text, encoding="utf-8"):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding=encoding, newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_basic_sum(self):
        path = self._csv("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(path), 15.0)

    def test_skips_malformed_rows(self):
        path = self._csv(
            "id,amount\n"
            "1,10\n"
            "2,\n"            # empty amount
            "3,abc\n"         # non-numeric
            "4,nan\n"         # not finite
            "5,inf\n"
            "6\n"             # short row: amount is None
            "7,5,extra\n"     # extra field ignored
            "8, 2.5 \n"       # surrounding whitespace is fine
        )
        self.assertEqual(sum_amount(path), 17.5)

    def test_bom_header(self):
        path = self._csv("﻿id,amount\n1,3\n", encoding="utf-8")
        self.assertEqual(sum_amount(path), 3.0)

    def test_column_order_irrelevant(self):
        path = self._csv("amount,id\n7,1\n")
        self.assertEqual(sum_amount(path), 7.0)

    def test_header_only_is_zero(self):
        path = self._csv("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_column_raises(self):
        path = self._csv("id,total\n1,5\n")
        with self.assertRaises(ValueError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
